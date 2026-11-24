/** Client for the REST API. Contracts: docs/api.md. */

export type Role = 'USER' | 'ADMIN';
export type Language = 'PL' | 'EN';

/** Response of GET /api/auth/me, register and login (spec 001/R6). */
export interface User {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  defaultLanguage: Language;
}

export interface FieldError {
  field: string;
  message: string;
}

/** The common error format of the API. */
export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  details?: FieldError[];
  /** 409 on POST /api/sessions: the user's active session. */
  activeSessionId?: string;
}

/** An HTTP answer with an error code. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ErrorBody | undefined,
  ) {
    super(body?.message ?? `HTTP ${status}`);
  }
}

type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();

/**
 * Calls `listener` whenever the API answers 401. The app then shows the
 * login page (spec 001, "User interface"). Returns an unsubscribe function.
 */
export function onUnauthorized(listener: Listener): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

/** Tells the app that the login session is gone, for example after a refused WebSocket. */
export function notifyUnauthorized(): void {
  unauthorizedListeners.forEach((listener) => listener());
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401) notifyUnauthorized();
    throw new ApiError(response.status, await readJson<ErrorBody>(response));
  }
  return (await readJson<T>(response)) as T;
}

async function readJson<T>(response: Response): Promise<T | undefined> {
  const text = await response.text();
  return text ? (JSON.parse(text) as T) : undefined;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export type Level = 'JUNIOR' | 'MID' | 'SENIOR';

/** Response of GET /api/modes (spec 002/R2). */
export interface ModesResponse {
  definitionVersion: string;
  modes: {
    key: string;
    name: string;
    phases: { key: string; name: string; timeLimitSeconds: number }[];
    totalSeconds: number;
  }[];
  levels: Level[];
}

export interface CreateSessionInput {
  mode: string;
  level: Level;
  language?: Language;
  liveNotes?: boolean;
}

export type SessionStatus = 'CREATED' | 'IN_PROGRESS' | 'EVALUATING' | 'COMPLETED' | 'EVALUATION_FAILED' | 'ABANDONED';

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
  status: 'PENDING' | 'ACTIVE' | 'DONE';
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

/** Payload of `message:new`. */
export interface MessageView {
  id: string;
  role: 'USER' | 'AGENT';
  source: 'TEXT' | 'VOICE';
  text: string;
  createdAt: string;
}

/** Payload of `requirement:new` (spec 005/R11). */
export interface RequirementView {
  id: string;
  text: string;
  /** The phase in which it was released. */
  phaseId: string;
  releasedAt: string;
}

/** Payload of `observation:new`: a live note (spec 005/R12). */
export interface ObservationView {
  id: string;
  phaseId: string;
  criterion: string;
  criterionName: string;
  sentiment: 'POSITIVE' | 'NEGATIVE';
  text: string;
  createdAt: string;
}

export interface PhaseState extends PhaseSummary {
  board: unknown;
  boardVersion: number;
  startedAt: string | null;
  endsAt: string | null;
  endedAt: string | null;
}

/** Full session state: the data of the `session:join` acknowledgement (spec 005/R1). */
export interface SessionState extends Omit<SessionSummary, 'phases'> {
  startedAt: string | null;
  deadlineAt: string | null;
  endedAt: string | null;
  phases: PhaseState[];
  messages: MessageView[];
  /** Released requirements, oldest first. */
  requirements: RequirementView[];
  observations: ObservationView[];
  pendingPhaseProposal: null;
  agentThinking: boolean;
}

export const api = {
  me: () => request<User>('GET', '/api/auth/me'),
  register: (input: RegisterInput) => request<User>('POST', '/api/auth/register', input),
  login: (input: LoginInput) => request<User>('POST', '/api/auth/login', input),
  logout: () => request<void>('POST', '/api/auth/logout'),
  modes: () => request<ModesResponse>('GET', '/api/modes'),
  createSession: (input: CreateSessionInput) => request<SessionSummary>('POST', '/api/sessions', input),
  deleteSession: (id: string) => request<void>('DELETE', `/api/sessions/${encodeURIComponent(id)}`),
};
