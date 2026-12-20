import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { ConflictException, Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { Authenticated, AuthService } from '../auth/auth.service';
import { LoginSessionEvents } from '../auth/login-session-events';
import { EventBus } from '../events/event-bus';
import type { Language } from '../generated/prisma/client';
import { HarnessService } from '../harness/harness.service';
import { SessionClock } from '../harness/session-clock';
import type { MessageView, SessionState } from '../sessions/session-views';
import { SessionsService } from '../sessions/sessions.service';
import type { Board } from '../sessions/board';
import { SpeechToText, TextToSpeech, VoiceUnavailableError } from '../voice/voice.clients';
import {
  BoardUpdateDto,
  JoinSessionDto,
  MAX_AUDIO_BYTES,
  PhaseRespondDto,
  SendMessageDto,
  validateNoPayload,
  validatePayload,
  validateRecording,
  VoiceOutputDto,
  VoiceRecordingDto,
} from './realtime.dto';
import { Ack, acknowledge, WsError } from './ws-error';

/** Data the gateway keeps on each socket. */
export interface SocketData {
  auth: Authenticated;
  /** The session this socket joined with `session:join`. */
  sessionId?: string;
  /** Set between `voice:recording` with `active: true` and the end of that recording. */
  recording?: { startedBeforeThinking: boolean };
}

export type AuthenticatedSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;

/** Voice fields of the full session state (spec 006/R8). */
export interface VoiceState {
  /** The speaker switch. */
  voiceOutput: boolean;
  /** False when the server has no voice provider (no ElevenLabs key). */
  voiceAvailable: boolean;
}

/** The full state in the `session:join` and `session:start` acknowledgements. */
export type LiveSessionView = SessionState & VoiceState;

const unauthorized = { code: 'UNAUTHORIZED', message: 'Login required' } as const;
const internalError = { code: 'INTERNAL_ERROR', message: 'Internal server error' } as const;
/** The same limit as a typed message (spec 005/R3). */
const MAX_MESSAGE_LENGTH = 2000;

/**
 * The one Socket.IO entry point (docs/api.md, "WebSocket API").
 * A connection needs the same login cookie as REST (spec 001/R7).
 * Logout closes the connections of that login session (spec 001/R5).
 * Session events: spec 005. Voice: spec 006. Every client event gets an acknowledgement.
 */
// A recording of 60 seconds must fit in one message (spec 006/R1). The Socket.IO default is 1 MB.
// HTTP polling sends binary data as base64, 4/3 of its size, so the limit covers that too.
@WebSocketGateway({ maxHttpBufferSize: Math.ceil((MAX_AUDIO_BYTES * 4) / 3) + 500_000 })
export class RealtimeGateway
  implements OnGatewayInit<Server>, OnGatewayConnection<AuthenticatedSocket>, OnGatewayDisconnect<AuthenticatedSocket>
{
  private readonly logger = new Logger(RealtimeGateway.name);
  /** Text to speech of each session, chained so the audio comes in message order. */
  private readonly speech = new Map<string, Promise<void>>();

  constructor(
    private readonly authService: AuthService,
    private readonly loginSessionEvents: LoginSessionEvents,
    private readonly sessions: SessionsService,
    private readonly harness: HarnessService,
    private readonly bus: EventBus,
    private readonly sessionClock: SessionClock,
    private readonly speechToText: SpeechToText,
    private readonly textToSpeech: TextToSpeech,
  ) {}

  afterInit(server: Server): void {
    server.use((socket, next) => {
      this.authService
        .authenticate(socket.handshake.headers.cookie)
        .then((auth) => {
          if (!auth) {
            next(Object.assign(new Error(unauthorized.message), { data: unauthorized }));
            return;
          }
          (socket.data as SocketData).auth = auth;
          next();
        })
        .catch((error: unknown) => {
          // The client gets only a generic error, never the internal message.
          this.logger.error(error instanceof Error ? error.stack : String(error));
          next(Object.assign(new Error(internalError.message), { data: internalError }));
        });
    });

    this.loginSessionEvents.onEnded((loginSessionId) => {
      server.to(loginSessionRoom(loginSessionId)).disconnectSockets(true);
    });

    this.bus.subscribe((sessionId, event) => {
      server.to(sessionRoom(sessionId)).emit(event.type, event.payload);
      // The agent voice follows its message (spec 006/R3).
      if (event.type === 'message:new' && event.payload.role === 'AGENT') {
        this.speak(server, sessionId, event.payload);
      }
    });
  }

  async handleConnection(socket: AuthenticatedSocket): Promise<void> {
    const { loginSessionId } = socket.data.auth;
    await socket.join(loginSessionRoom(loginSessionId));
    // A logout between the handshake and the join did not reach this socket.
    if (!(await this.authService.isLoginSessionActive(loginSessionId))) {
      socket.disconnect(true);
    }
  }

  /** A closed connection cannot finish its recording (spec 006/R5). */
  handleDisconnect(socket: AuthenticatedSocket): void {
    if (socket.data.sessionId && socket.data.recording) this.harness.setRecording(socket.data.sessionId, false);
  }

  /** Joins an own session and returns its full state (spec 005/R1). Also used to resume. */
  @SubscribeMessage('session:join')
  join(@ConnectedSocket() socket: AuthenticatedSocket, @MessageBody() payload: unknown): Promise<Ack<LiveSessionView>> {
    return acknowledge(async () => {
      const { sessionId } = await validatePayload(JoinSessionDto, payload);
      const userId = socket.data.auth.user.id;
      await this.sessions.assertOwner(userId, sessionId);
      if (socket.data.sessionId && socket.data.sessionId !== sessionId) {
        await socket.leave(sessionRoom(socket.data.sessionId));
      }
      // Join the room before reading the state, so no event falls between the two.
      socket.data.sessionId = sessionId;
      await socket.join(sessionRoom(sessionId));
      const state = await this.sessions.getState(userId, sessionId);
      return { ...state, agentThinking: this.harness.isThinking(sessionId), ...(await this.voiceState(sessionId)) };
    });
  }

  /** Starts the conversation; the agent asks its first question (spec 005/R2). */
  @SubscribeMessage('session:start')
  start(@ConnectedSocket() socket: AuthenticatedSocket, @MessageBody() payload: unknown): Promise<Ack<LiveSessionView>> {
    return acknowledge(async () => {
      validateNoPayload(payload);
      const sessionId = joinedSession(socket);
      const state = await this.sessions.start(socket.data.auth.user.id, sessionId);
      this.bus.publish(sessionId, { type: 'session:status', payload: { status: state.status } });
      if (state.deadlineAt) this.sessionClock.track(sessionId, Date.parse(state.deadlineAt), phaseTimerOf(state));
      void this.harness.handle(sessionId, { type: 'start' });
      return { ...state, ...(await this.voiceState(sessionId)) };
    });
  }

  /** A text message of the user (spec 005/R3). */
  @SubscribeMessage('message:send')
  sendMessage(@ConnectedSocket() socket: AuthenticatedSocket, @MessageBody() payload: unknown): Promise<Ack<MessageView>> {
    return acknowledge(async () => {
      const sessionId = joinedSession(socket);
      const { text } = await validatePayload(SendMessageDto, payload);
      const message = await this.sessions.addUserMessage(socket.data.auth.user.id, sessionId, text);
      this.bus.publish(sessionId, { type: 'message:new', payload: message });
      void this.harness.handle(sessionId, { type: 'user-message' });
      return message;
    });
  }

  /**
   * The user ends the session (spec 005/R16, R17). Only in IN_PROGRESS.
   * The acknowledgement data is the full state after the end.
   */
  @SubscribeMessage('session:end')
  end(@ConnectedSocket() socket: AuthenticatedSocket, @MessageBody() payload: unknown): Promise<Ack<LiveSessionView>> {
    return acknowledge(async () => {
      validateNoPayload(payload);
      const sessionId = joinedSession(socket);
      const userId = socket.data.auth.user.id;
      const before = await this.sessions.getState(userId, sessionId);
      if (before.status !== 'IN_PROGRESS') throw new ConflictException('Session is not in progress');
      await this.sessionClock.end(sessionId);
      return { ...(await this.sessions.getState(userId, sessionId)), ...(await this.voiceState(sessionId)) };
    });
  }

  /**
   * The answer to a phase change proposal (spec 005/R14). Accept: the board
   * is saved, the next phase starts and `phase:changed` is emitted. Decline:
   * the next proposal comes at the earliest 3 minutes later. Without a
   * waiting proposal: INVALID_STATE. The acknowledgement data is the full state.
   */
  @SubscribeMessage('phase:respond')
  respondToPhase(
    @ConnectedSocket() socket: AuthenticatedSocket,
    @MessageBody() payload: unknown,
  ): Promise<Ack<LiveSessionView>> {
    return acknowledge(async () => {
      const sessionId = joinedSession(socket);
      const { accept } = await validatePayload(PhaseRespondDto, payload);
      const userId = socket.data.auth.user.id;
      if (accept) {
        const nextPhaseId = await this.sessions.acceptPhaseProposal(userId, sessionId);
        let changed: boolean;
        try {
          changed = await this.sessionClock.changePhase(sessionId);
        } catch (error) {
          // The phase did not change: the proposal waits again, so the user can answer again.
          await this.sessions.proposePhase(sessionId, nextPhaseId);
          throw error;
        }
        if (!changed) throw new ConflictException('Session is not in progress');
      } else {
        this.harness.trackPhase(sessionId, await this.sessions.declinePhaseProposal(userId, sessionId));
      }
      const state = await this.sessions.getState(userId, sessionId);
      return { ...state, agentThinking: this.harness.isThinking(sessionId), ...(await this.voiceState(sessionId)) };
    });
  }

  /**
   * The full board of the current phase (spec 004/R4). The next version is
   * stored in Redis and acknowledged. A change that is more than a move
   * starts the board change trigger of the harness (spec 005/R7).
   */
  @SubscribeMessage('board:update')
  updateBoard(
    @ConnectedSocket() socket: AuthenticatedSocket,
    @MessageBody() payload: unknown,
  ): Promise<Ack<{ phaseId: string; version: number }>> {
    return acknowledge(async () => {
      const sessionId = joinedSession(socket);
      const { phaseId, version, nodes, edges } = await validatePayload(BoardUpdateDto, payload);
      const board: Board = { nodes: nodes.map(toBoardNode), edges: edges.map(toBoardEdge) };
      const accepted = await this.sessions.updateBoard(socket.data.auth.user.id, sessionId, phaseId, version, board);
      if (accepted.contentChanged) this.harness.boardChanged(sessionId);
      return { phaseId, version };
    });
  }

  /**
   * A recording from "Mów" (spec 006/R1, R2). SpeechToText turns the audio
   * into text, which becomes a user message with source VOICE. The audio is
   * never stored or logged (spec 006/R6).
   */
  @SubscribeMessage('voice:send')
  sendVoice(@ConnectedSocket() socket: AuthenticatedSocket, @MessageBody() payload: unknown): Promise<Ack<MessageView>> {
    return acknowledge(async () => {
      const sessionId = joinedSession(socket);
      try {
        const { audio, mimeType } = await validateRecording(payload);
        const userId = socket.data.auth.user.id;
        const language = await this.sessions.languageOfRunning(userId, sessionId);
        // The user cannot interrupt the agent (spec 006/R4). A recording that started
        // before the agent began to think is kept: it answers the agent, it does not interrupt it.
        if (this.harness.isThinking(sessionId) && !socket.data.recording?.startedBeforeThinking) {
          throw new WsError('INVALID_STATE', 'The agent is answering');
        }
        const text = await this.transcribe(sessionId, audio, mimeType, language);
        const message = await this.sessions.addUserMessage(userId, sessionId, text, 'VOICE');
        this.bus.publish(sessionId, { type: 'message:new', payload: message });
        void this.harness.handle(sessionId, { type: 'user-message' });
        return message;
      } finally {
        this.endRecording(socket, sessionId);
      }
    });
  }

  /** Speaker switch (spec 006/R8). Kept in the live session state, so it survives a refresh. */
  @SubscribeMessage('voice:output')
  setVoiceOutput(
    @ConnectedSocket() socket: AuthenticatedSocket,
    @MessageBody() payload: unknown,
  ): Promise<Ack<{ enabled: boolean }>> {
    return acknowledge(async () => {
      const sessionId = joinedSession(socket);
      const { enabled } = await validatePayload(VoiceOutputDto, payload);
      await this.sessions.setVoiceOutput(socket.data.auth.user.id, sessionId, enabled);
      return { enabled };
    });
  }

  /**
   * The user pressed or released "Mów". While recording, the agent takes no own-initiative turn (spec 006/R5).
   * Only in IN_PROGRESS, else INVALID_STATE.
   */
  @SubscribeMessage('voice:recording')
  setRecording(@ConnectedSocket() socket: AuthenticatedSocket, @MessageBody() payload: unknown): Promise<Ack<void>> {
    return acknowledge(async () => {
      const sessionId = joinedSession(socket);
      const { active } = await validatePayload(VoiceRecordingDto, payload);
      await this.sessions.languageOfRunning(socket.data.auth.user.id, sessionId);
      if (active) {
        socket.data.recording = { startedBeforeThinking: !this.harness.isThinking(sessionId) };
        this.harness.setRecording(sessionId, true);
      } else {
        this.endRecording(socket, sessionId);
      }
    });
  }

  private endRecording(socket: AuthenticatedSocket, sessionId: string): void {
    socket.data.recording = undefined;
    this.harness.setRecording(sessionId, false);
  }

  /** VOICE_FAILED when speech to text fails or finds no words (spec 006/R7). */
  private async transcribe(sessionId: string, audio: Buffer, mimeType: string, language: Language): Promise<string> {
    let text: string;
    try {
      text = await this.speechToText.transcribe(audio, mimeType, language);
    } catch (error) {
      if (error instanceof VoiceUnavailableError) throw new WsError('VOICE_FAILED', error.message);
      this.logger.warn(`Speech to text failed in session ${sessionId}: ${errorMessage(error)}`);
      throw new WsError('VOICE_FAILED', 'Speech to text failed');
    }
    const trimmed = text.trim();
    if (!trimmed) throw new WsError('VOICE_FAILED', 'No speech was recognised');
    return trimmed.slice(0, MAX_MESSAGE_LENGTH);
  }

  private async voiceState(sessionId: string): Promise<VoiceState> {
    const voice = await this.sessions.agentVoice(sessionId);
    return {
      voiceOutput: voice?.enabled ?? true,
      voiceAvailable: this.speechToText.available && this.textToSpeech.available,
    };
  }

  /** Queues the agent voice of a message. The messages of one session are spoken in order. */
  private speak(server: Server, sessionId: string, message: MessageView): void {
    // Read the speaker switch now: the switch at the time of the message decides its voice (spec 006/R8).
    const voice = this.textToSpeech.available ? this.sessions.agentVoice(sessionId) : Promise.resolve(undefined);
    voice.catch(() => undefined);
    const previous = this.speech.get(sessionId) ?? Promise.resolve();
    const current = previous.then(() => this.sendAgentAudio(server, sessionId, message, voice));
    this.speech.set(sessionId, current);
    void current.finally(() => {
      if (this.speech.get(sessionId) === current) this.speech.delete(sessionId);
    });
  }

  /**
   * Sends `agent:audio` when the speaker switch is on (spec 006/R3, R8).
   * When text to speech fails, the text answer stays and no audio plays (spec 006/R7).
   */
  private async sendAgentAudio(
    server: Server,
    sessionId: string,
    message: MessageView,
    voiceAtMessage: Promise<{ enabled: boolean; language: Language } | undefined>,
  ): Promise<void> {
    if (!this.textToSpeech.available || !message.text.trim()) return;
    // The agent never talks over a user who records (product.md, "Voice"). The text stays.
    if (this.harness.isRecording(sessionId)) return;
    try {
      const voice = await voiceAtMessage;
      if (!voice?.enabled) return;
      const { audio, mimeType } = await this.textToSpeech.synthesize(message.text, voice.language);
      server.to(sessionRoom(sessionId)).emit('agent:audio', { messageId: message.id, audio, mimeType });
    } catch (error) {
      this.logger.warn(`Text to speech failed in session ${sessionId}: ${errorMessage(error)}`);
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Plain objects in a fixed field order: the stored board has no DTO class instances. */
function toBoardNode(node: BoardUpdateDto['nodes'][number]): Board['nodes'][number] {
  return {
    id: node.id,
    type: node.type,
    position: { x: node.position.x, y: node.position.y },
    data: toNodeData(node.data),
  };
}

/** Only the fields that were sent, in a fixed order, so a card and a screen keep their own shape. */
function toNodeData(data: BoardUpdateDto['nodes'][number]['data']): Board['nodes'][number]['data'] {
  return {
    ...(data.text === undefined ? {} : { text: data.text }),
    ...(data.title === undefined ? {} : { title: data.title }),
    ...(data.blocks === undefined ? {} : { blocks: data.blocks.map((block) => ({ kind: block.kind, text: block.text })) }),
  };
}

function toBoardEdge(edge: BoardUpdateDto['edges'][number]): Board['edges'][number] {
  const { id, source, target, label } = edge;
  return label === undefined ? { id, source, target } : { id, source, target, label };
}

/** End of the active phase when a next phase follows: the phase timer. The last phase gets none (spec 005/R13). */
function phaseTimerOf(state: SessionState): number | undefined {
  const active = state.phases.find((phase) => phase.status === 'ACTIVE');
  const hasNext = active !== undefined && state.phases.some((phase) => phase.order > active.order);
  return hasNext && active.endsAt ? Date.parse(active.endsAt) : undefined;
}

function joinedSession(socket: AuthenticatedSocket): string {
  if (!socket.data.sessionId) throw new WsError('INVALID_STATE', 'Join a session first');
  return socket.data.sessionId;
}

function loginSessionRoom(loginSessionId: string): string {
  return `login-session:${loginSessionId}`;
}

function sessionRoom(sessionId: string): string {
  return `session:${sessionId}`;
}
