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

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401) unauthorizedListeners.forEach((listener) => listener());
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

export const api = {
  me: () => request<User>('GET', '/api/auth/me'),
  register: (input: RegisterInput) => request<User>('POST', '/api/auth/register', input),
  login: (input: LoginInput) => request<User>('POST', '/api/auth/login', input),
  logout: () => request<void>('POST', '/api/auth/logout'),
};
