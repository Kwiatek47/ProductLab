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
  requirements: unknown[];
  observations: unknown[];
  pendingPhaseProposal: null;
  agentThinking: boolean;
}

/** Body of POST /api/tasks (spec 002/R3). */
export interface TaskInput {
  title: string;
  text: string;
  modes: string[];
  level: Level;
  expectedTopics: string[];
  plannedRequirements: string[];
}

/** Admin task item of GET, POST and PUT /api/tasks (spec 002, "Contracts"). */
export interface AdminTask extends TaskInput {
  id: string;
  number: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  sessionCount: number;
  averageScore: number | null;
}

/** A page of a list (docs/api.md, "Common rules"). */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

/** Query of GET /api/tasks. Without `archived` the list has active and archived tasks. */
export interface AdminTaskQuery {
  search?: string;
  mode?: string;
  archived?: boolean;
  page?: number;
  limit?: number;
}

/** "?search=a&archived=false" with the given values in a fixed order; empty values are left out. */
function adminTaskQuery(query: AdminTaskQuery): string {
  const params = new URLSearchParams();
  for (const key of ['search', 'mode', 'archived', 'page', 'limit'] as const) {
    const value = query[key];
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

const taskPath = (id: string) => `/api/tasks/${encodeURIComponent(id)}`;

export const api = {
  me: () => request<User>('GET', '/api/auth/me'),
  register: (input: RegisterInput) => request<User>('POST', '/api/auth/register', input),
  login: (input: LoginInput) => request<User>('POST', '/api/auth/login', input),
  logout: () => request<void>('POST', '/api/auth/logout'),
  modes: () => request<ModesResponse>('GET', '/api/modes'),
  createSession: (input: CreateSessionInput) => request<SessionSummary>('POST', '/api/sessions', input),
  deleteSession: (id: string) => request<void>('DELETE', `/api/sessions/${encodeURIComponent(id)}`),
  adminTasks: (query: AdminTaskQuery) => request<Page<AdminTask>>('GET', `/api/tasks${adminTaskQuery(query)}`),
  createTask: (input: TaskInput) => request<AdminTask>('POST', '/api/tasks', input),
  /** `{ archived: false }` restores an archived task. */
  updateTask: (id: string, input: Partial<TaskInput> & { archived?: boolean }) =>
    request<AdminTask>('PUT', taskPath(id), input),
  archiveTask: (id: string) => request<void>('DELETE', taskPath(id)),
};
