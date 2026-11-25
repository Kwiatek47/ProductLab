import { findMode, findPhase, totalSeconds } from '../catalog/definitions';
import type {
  Language,
  Level,
  Message,
  MessageRole,
  MessageSource,
  PhaseStatus,
  Session,
  SessionPhase,
  SessionStatus,
  Task,
} from '../generated/prisma/client';
import type { PhaseView } from '../harness/interview-sessions';
import type { ObservationView, RequirementView } from './requirement-views';

/** What a user sees of a task. Never the hidden notes. */
export interface TaskView {
  id: string;
  number: number;
  title: string;
  text: string;
}

export interface PhaseSummary {
  id: string;
  order: number;
  key: string;
  name: string;
  timeLimitSeconds: number;
  status: PhaseStatus;
}

/** Response of POST /api/sessions (spec 003/R1). */
export interface SessionSummary {
  id: string;
  status: SessionStatus;
  mode: string;
  level: Level;
  language: Language;
  liveNotes: boolean;
  definitionVersion: string;
  createdAt: string;
  task: TaskView;
  phases: PhaseSummary[];
  totalSeconds: number;
}

export interface PhaseState extends PhaseSummary {
  board: unknown;
  boardVersion: number;
  startedAt: string | null;
  endsAt: string | null;
  endedAt: string | null;
}

/** Payload of `message:new` and an item of the state's message list. */
export interface MessageView {
  id: string;
  role: MessageRole;
  source: MessageSource;
  text: string;
  createdAt: string;
}

/** Full state of a session: the data of the `session:join` acknowledgement (spec 005/R1). */
export interface SessionState extends Omit<SessionSummary, 'phases'> {
  startedAt: string | null;
  deadlineAt: string | null;
  endedAt: string | null;
  phases: PhaseState[];
  messages: MessageView[];
  /** Released requirements, oldest first. SessionsService.getState fills it. */
  requirements: RequirementView[];
  /** Live notes, oldest first. SessionsService.getState fills it. */
  observations: ObservationView[];
  /** Phase change proposal waiting for the user (spec 005/R13). SessionsService.getState fills it. */
  pendingPhaseProposal: { nextPhase: PhaseView } | null;
  agentThinking: boolean;
}

/**
 * Response of GET /api/sessions/:id (spec 008/R2): the full state without
 * the parts that only a live session has.
 */
export type SessionDetails = Omit<SessionState, 'agentThinking' | 'pendingPhaseProposal'>;

export type SessionWithTaskAndPhases = Session & { task: Task; phases: SessionPhase[] };

export function toTaskView(task: Task): TaskView {
  return { id: task.id, number: task.number, title: task.title, text: task.text };
}

export function toPhaseSummary(phase: SessionPhase): PhaseSummary {
  const definition = findPhase(phase.phaseKey);
  return {
    id: phase.id,
    order: phase.order,
    key: phase.phaseKey,
    name: definition?.name ?? phase.phaseKey,
    timeLimitSeconds: definition?.timeLimitSeconds ?? 0,
    status: phase.status,
  };
}

export function toSessionSummary(session: SessionWithTaskAndPhases): SessionSummary {
  const mode = findMode(session.mode);
  return {
    id: session.id,
    status: session.status,
    mode: session.mode,
    level: session.level,
    language: session.language,
    liveNotes: session.liveNotes,
    definitionVersion: session.definitionVersion,
    createdAt: session.createdAt.toISOString(),
    task: toTaskView(session.task),
    phases: sortedPhases(session.phases).map(toPhaseSummary),
    totalSeconds: mode ? totalSeconds(mode) : 0,
  };
}

export function toSessionState(
  session: SessionWithTaskAndPhases,
  messages: Message[],
  agentThinking: boolean,
): SessionState {
  return {
    ...toSessionSummary(session),
    startedAt: iso(session.startedAt),
    deadlineAt: iso(session.deadlineAt),
    endedAt: iso(session.endedAt),
    phases: sortedPhases(session.phases).map(toPhaseState),
    messages: messages.map(toMessageView),
    requirements: [],
    observations: [],
    pendingPhaseProposal: null,
    agentThinking,
  };
}

/** A phase with its board and times, as in the full state and in `phase:changed`. */
export function toPhaseState(phase: SessionPhase): PhaseState {
  return {
    ...toPhaseSummary(phase),
    board: phase.board,
    boardVersion: phase.boardVersion,
    startedAt: iso(phase.startedAt),
    endsAt: iso(phase.endsAt),
    endedAt: iso(phase.endedAt),
  };
}

/** A phase as a proposal names it (spec 005/R13). */
export function toPhaseView(phase: SessionPhase): PhaseView {
  return { id: phase.id, key: phase.phaseKey, name: findPhase(phase.phaseKey)?.name ?? phase.phaseKey };
}

export function toMessageView(message: Message): MessageView {
  return {
    id: message.id,
    role: message.role,
    source: message.source,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
  };
}

function sortedPhases(phases: SessionPhase[]): SessionPhase[] {
  return [...phases].sort((a, b) => a.order - b.order);
}

function iso(date: Date | null): string | null {
  return date ? date.toISOString() : null;
}
