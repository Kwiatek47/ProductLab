/** Client for the REST API. Contracts: docs/api.md. */

import type { Board } from './board';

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

/**
 * Counts the logins of this page. A request remembers the login it started under. Its 401 logs
 * out only that login: a request of an old page that answers after a new login must not log
 * the new login out (a race seen in CI, between the end of logout and the switch to login).
 */
let loginGeneration = 0;

/** Requests that have not answered yet. Logout aborts them. */
const runningRequests = new Set<AbortController>();

/**
 * Aborts every running request. After logout or account delete their answers (401) belong to
 * the old login session: they must not show an error or log out a new login.
 */
function abortRunningRequests(): void {
  runningRequests.forEach((controller) => controller.abort());
  runningRequests.clear();
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const generation = loginGeneration;
  runningRequests.add(controller);
  try {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    // An aborted request can still get its answer: it is ignored.
    controller.signal.throwIfAborted();
    if (!response.ok) {
      if (response.status === 401 && generation === loginGeneration) notifyUnauthorized();
      throw new ApiError(response.status, await readJson<ErrorBody>(response));
    }
    return (await readJson<T>(response)) as T;
  } finally {
    runningRequests.delete(controller);
  }
}

/** A new login session started: answers of requests from before it no longer log anyone out. */
function newLogin(user: User): User {
  loginGeneration += 1;
  return user;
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

/** Body of PUT /api/users/me (spec 001/R8). */
export interface ProfileInput {
  displayName: string;
  defaultLanguage: Language;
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
  /** A task picked from the list (spec 003/R2). Without it the API draws a task. */
  taskId?: string;
}

/** A paginated list (docs/api.md, "Common rules"). */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export type OwnTaskStatus = 'NEW' | 'TRIED' | 'SOLVED';

/** An item of GET /api/tasks/available (spec 002/R5). */
export interface AvailableTask {
  id: string;
  number: number;
  title: string;
  text: string;
  modes: string[];
  level: Level;
  status: OwnTaskStatus;
  bestScore: number | null;
}

/** An item of GET /api/sessions (spec 008/R1). */
export interface SessionListItem {
  id: string;
  status: SessionStatus;
  mode: string;
  level: Level;
  language: Language;
  createdAt: string;
  task: { id: string; number: number; title: string };
  overallScore: number | null;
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

/** Payload of `phase:proposed` and the waiting proposal in the full state (spec 005/R13). */
export interface PhaseProposal {
  nextPhase: { id: string; key: string; name: string };
}

/** Payload of `phase:changed` (spec 005/R14): the new active phase and its end time. */
export interface PhaseChange {
  phase: PhaseState;
  endsAt: string;
}

export interface PhaseState extends PhaseSummary {
  board: Board;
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
  /** The proposal of the next phase that waits for the user (spec 005/R13), else null. */
  pendingPhaseProposal: PhaseProposal | null;
  agentThinking: boolean;
  /** Speaker switch: the agent voice is on (spec 006/R8). */
  voiceOutput: boolean;
  /** False when the server has no voice provider: "Mów" and the speaker switch are disabled. */
  voiceAvailable: boolean;
}

/**
 * Response of GET /api/sessions/:id (spec 008/R2): the session for the
 * history, with its boards, conversation, released requirements and live notes.
 */
export type SessionDetails = Omit<
  SessionState,
  'agentThinking' | 'pendingPhaseProposal' | 'voiceOutput' | 'voiceAvailable'
>;

/** Page size of the history tab. */
export const HISTORY_PAGE_SIZE = 20;

/** Payload of `agent:audio` (spec 006/R3). */
export interface AgentAudio {
  messageId: string;
  audio: ArrayBuffer;
  mimeType: string;
}

/** Response of GET /api/sessions/:id/evaluation (spec 007/R7): the result of a COMPLETED session. */
export interface EvaluationView {
  sessionId: string;
  /** From 0 to 100 (spec 007/R4). */
  overallScore: number;
  /** Exactly 3 texts, in the session language. */
  strengths: string[];
  /** Exactly 3 texts, in the session language. */
  improvements: string[];
  createdAt: string;
  /** Criteria grouped by phase, in the order of the session phases. */
  phases: {
    key: string;
    name: string;
    criteria: { key: string; name: string; score: number; justification: string }[];
  }[];
}

/** Response of GET /api/progress (spec 008/R4). */
export interface Progress {
  /** COMPLETED sessions. */
  sessions: number;
  /** Average overall score (0 to 100), or null without a result. */
  averageScore: number | null;
  /** Last overall score minus the first one, or null without a result. */
  scoreChange: number | null;
  solvedTasks: number;
  activeTasks: number;
  /** One score list per criterion, each in date order. */
  criteria: { key: string; name: string; scores: { sessionId: string; date: string; score: number }[] }[];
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

/** Query of GET /api/tasks. Without `archived` the list has active and archived tasks. */
export interface AdminTaskQuery {
  search?: string;
  mode?: string;
  archived?: boolean;
  page?: number;
  limit?: number;
}

/** Item of GET /api/users and answer of PUT /api/users/:id/role (spec 002/R8). */
export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  createdAt: string;
  sessionCount: number;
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
  register: (input: RegisterInput) => request<User>('POST', '/api/auth/register', input).then(newLogin),
  login: (input: LoginInput) => request<User>('POST', '/api/auth/login', input).then(newLogin),
  /** Ends the login session, then aborts the requests that are still running. */
  logout: () => request<void>('POST', '/api/auth/logout').finally(abortRunningRequests),
  updateProfile: (input: ProfileInput) => request<User>('PUT', '/api/users/me', input),
  /** Deletes the account, then aborts the requests that are still running. A failed delete keeps them. */
  deleteAccount: () => request<void>('DELETE', '/api/users/me').then(abortRunningRequests),
  modes: () => request<ModesResponse>('GET', '/api/modes'),
  createSession: (input: CreateSessionInput) => request<SessionSummary>('POST', '/api/sessions', input),
  /** Deletes a session that is not in progress (spec 008/R3). */
  deleteSession: (id: string) => request<void>('DELETE', `/api/sessions/${encodeURIComponent(id)}`),
  /** "Wróć" in the brief: deletes the session only while it is still CREATED, else 409 (spec 003/R7). */
  deleteCreatedSession: (id: string) =>
    request<void>('DELETE', `/api/sessions/${encodeURIComponent(id)}?status=CREATED`),
  sessionDetails: (id: string) => request<SessionDetails>('GET', `/api/sessions/${encodeURIComponent(id)}`),
  /** One page of the own session history, newest first (spec 008/R1). Without `status`: every status. */
  sessionHistory: (page: number, status?: SessionStatus) =>
    request<Page<SessionListItem>>(
      'GET',
      `/api/sessions?page=${page}&limit=${HISTORY_PAGE_SIZE}${status ? `&status=${status}` : ''}`,
    ),
  evaluation: (sessionId: string) =>
    request<EvaluationView>('GET', `/api/sessions/${encodeURIComponent(sessionId)}/evaluation`),
  /** Retries a failed evaluation (spec 007/R8): 202, then the session is EVALUATING. 409 for another status. */
  retryEvaluation: (sessionId: string) =>
    request<void>('POST', `/api/sessions/${encodeURIComponent(sessionId)}/evaluation`),
  availableTasks: (page: number) =>
    request<Page<AvailableTask>>('GET', `/api/tasks/available?page=${page}&limit=${AVAILABLE_TASKS_PAGE_SIZE}`),
  /** The user's CREATED or IN_PROGRESS session, if any (spec 003/R5): at most one exists. */
  activeSessions: () => request<Page<SessionListItem>>('GET', '/api/sessions?status=CREATED,IN_PROGRESS&limit=1'),
  progress: () => request<Progress>('GET', '/api/progress'),
  adminTasks: (query: AdminTaskQuery) => request<Page<AdminTask>>('GET', `/api/tasks${adminTaskQuery(query)}`),
  createTask: (input: TaskInput) => request<AdminTask>('POST', '/api/tasks', input),
  /** `{ archived: false }` restores an archived task. */
  updateTask: (id: string, input: Partial<TaskInput> & { archived?: boolean }) =>
    request<AdminTask>('PUT', taskPath(id), input),
  archiveTask: (id: string) => request<void>('DELETE', taskPath(id)),
  adminUsers: (page: number, limit: number) => request<Page<AdminUser>>('GET', `/api/users?page=${page}&limit=${limit}`),
  changeRole: (id: string, role: Role) =>
    request<AdminUser>('PUT', `/api/users/${encodeURIComponent(id)}/role`, { role }),
};

/** The largest page the API allows. */
export const AVAILABLE_TASKS_PAGE_SIZE = 100;

/** Every available task: the home page filters, searches and draws on the whole list. */
export async function allAvailableTasks(): Promise<AvailableTask[]> {
  const tasks: AvailableTask[] = [];
  for (let page = 1; ; page += 1) {
    const response = await api.availableTasks(page);
    tasks.push(...response.items);
    if (response.items.length === 0 || tasks.length >= response.total) return tasks;
  }
}
