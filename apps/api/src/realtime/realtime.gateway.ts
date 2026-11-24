import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { ConflictException } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { Authenticated, AuthService } from '../auth/auth.service';
import { LoginSessionEvents } from '../auth/login-session-events';
import { EventBus } from '../events/event-bus';
import { HarnessService } from '../harness/harness.service';
import { SessionClock } from '../harness/session-clock';
import type { MessageView, SessionState } from '../sessions/session-views';
import { SessionsService } from '../sessions/sessions.service';
import type { Board } from '../sessions/board';
import { BoardUpdateDto, JoinSessionDto, SendMessageDto, validateNoPayload, validatePayload } from './realtime.dto';
import { Ack, acknowledge, WsError } from './ws-error';

/** Data the gateway keeps on each socket. */
export interface SocketData {
  auth: Authenticated;
  /** The session this socket joined with `session:join`. */
  sessionId?: string;
}

export type AuthenticatedSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;

const unauthorized = { code: 'UNAUTHORIZED', message: 'Login required' } as const;

/**
 * The one Socket.IO entry point (docs/api.md, "WebSocket API").
 * A connection needs the same login cookie as REST (spec 001/R7).
 * Logout closes the connections of that login session (spec 001/R5).
 * Session events: spec 005. Every client event gets an acknowledgement.
 */
@WebSocketGateway()
export class RealtimeGateway implements OnGatewayInit<Server>, OnGatewayConnection<AuthenticatedSocket> {
  constructor(
    private readonly authService: AuthService,
    private readonly loginSessionEvents: LoginSessionEvents,
    private readonly sessions: SessionsService,
    private readonly harness: HarnessService,
    private readonly bus: EventBus,
    private readonly sessionClock: SessionClock,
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
        .catch((error: unknown) => next(error instanceof Error ? error : new Error(String(error))));
    });

    this.loginSessionEvents.onEnded((loginSessionId) => {
      server.to(loginSessionRoom(loginSessionId)).disconnectSockets(true);
    });

    this.bus.subscribe((sessionId, event) => {
      server.to(sessionRoom(sessionId)).emit(event.type, event.payload);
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

  /** Joins an own session and returns its full state (spec 005/R1). Also used to resume. */
  @SubscribeMessage('session:join')
  join(@ConnectedSocket() socket: AuthenticatedSocket, @MessageBody() payload: unknown): Promise<Ack<SessionState>> {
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
      return { ...state, agentThinking: this.harness.isThinking(sessionId) };
    });
  }

  /** Starts the conversation; the agent asks its first question (spec 005/R2). */
  @SubscribeMessage('session:start')
  start(@ConnectedSocket() socket: AuthenticatedSocket): Promise<Ack<SessionState>> {
    return acknowledge(async () => {
      const sessionId = joinedSession(socket);
      const state = await this.sessions.start(socket.data.auth.user.id, sessionId);
      this.bus.publish(sessionId, { type: 'session:status', payload: { status: state.status } });
      if (state.deadlineAt) this.sessionClock.track(sessionId, Date.parse(state.deadlineAt));
      void this.harness.handle(sessionId, { type: 'start' });
      return state;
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
  end(@ConnectedSocket() socket: AuthenticatedSocket, @MessageBody() payload: unknown): Promise<Ack<SessionState>> {
    return acknowledge(async () => {
      validateNoPayload(payload);
      const sessionId = joinedSession(socket);
      const userId = socket.data.auth.user.id;
      const before = await this.sessions.getState(userId, sessionId);
      if (before.status !== 'IN_PROGRESS') throw new ConflictException('Session is not in progress');
      await this.sessionClock.end(sessionId);
      return this.sessions.getState(userId, sessionId);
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
}

/** Plain objects in a fixed field order: the stored board has no DTO class instances. */
function toBoardNode(node: BoardUpdateDto['nodes'][number]): Board['nodes'][number] {
  return {
    id: node.id,
    type: node.type,
    position: { x: node.position.x, y: node.position.y },
    data: { text: node.data.text },
  };
}

function toBoardEdge(edge: BoardUpdateDto['edges'][number]): Board['edges'][number] {
  const { id, source, target, label } = edge;
  return label === undefined ? { id, source, target } : { id, source, target, label };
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
