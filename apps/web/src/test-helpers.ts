import { vi } from 'vitest';
import type { ModesResponse, SessionState, User } from './api';
import { SocketError, type SessionSocket } from './session-socket';

export const testUser: User = {
  id: 'user-1',
  email: 'anna@example.com',
  displayName: 'Anna Nowak',
  role: 'USER',
  defaultLanguage: 'PL',
};

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** A fixed answer, or a promise of one for a request that the test answers later. */
type Route = () => Response | Promise<Response>;

/**
 * Replaces fetch with fixed answers per "METHOD /path".
 * A request without a route fails the test.
 */
export function stubFetch(routes: Record<string, Route>) {
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`;
    const route = routes[key];
    if (!route) throw new Error(`Unexpected request: ${key}`);
    return Promise.resolve(route());
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

/** The JSON body of the first request sent through a stubbed fetch. */
export function sentBody(fetch: ReturnType<typeof stubFetch>): unknown {
  const body = fetch.mock.calls[0]?.[1]?.body;
  return typeof body === 'string' ? JSON.parse(body) : undefined;
}

export const testModes: ModesResponse = {
  definitionVersion: '2026-11-24.1',
  modes: [
    {
      key: 'SYSTEM_DESIGN',
      name: 'System Design',
      phases: [{ key: 'system_design', name: 'Projekt systemu', timeLimitSeconds: 900 }],
      totalSeconds: 900,
    },
  ],
  levels: ['JUNIOR', 'MID', 'SENIOR'],
};

/** A session in the brief state (CREATED). */
export const createdState: SessionState = {
  id: 'session-1',
  status: 'CREATED',
  mode: 'SYSTEM_DESIGN',
  level: 'MID',
  language: 'PL',
  liveNotes: true,
  definitionVersion: '2026-11-24.1',
  createdAt: '2026-11-24T10:00:00.000Z',
  task: { id: 'task-1', number: 3, title: 'Skracacz linków', text: 'Zaprojektuj serwis skracający linki.' },
  phases: [
    {
      id: 'phase-1',
      order: 0,
      key: 'system_design',
      name: 'Projekt systemu',
      timeLimitSeconds: 900,
      status: 'PENDING',
      board: { nodes: [], edges: [] },
      boardVersion: 0,
      startedAt: null,
      endsAt: null,
      endedAt: null,
    },
  ],
  totalSeconds: 900,
  startedAt: null,
  deadlineAt: null,
  endedAt: null,
  messages: [],
  requirements: [],
  observations: [],
  pendingPhaseProposal: null,
  agentThinking: false,
  voiceOutput: true,
  voiceAvailable: true,
};

/** The same session after "Zaczynamy". */
export const startedState: SessionState = {
  ...createdState,
  status: 'IN_PROGRESS',
  startedAt: '2026-11-24T10:00:00.000Z',
  deadlineAt: '2026-11-24T10:15:00.000Z',
  phases: createdState.phases.map((phase) => ({
    ...phase,
    status: 'ACTIVE',
    startedAt: '2026-11-24T10:00:00.000Z',
    endsAt: '2026-11-24T10:15:00.000Z',
  })),
};

type Responder = (payload: unknown) => unknown;

/**
 * A SessionSocket without a network. Tests answer client events with
 * `respond()` and send server events with `emitFromServer()`.
 */
export class FakeSessionSocket implements SessionSocket {
  readonly sent: { event: string; payload: unknown }[] = [];
  closed = false;
  private readonly handlers = new Map<string, Set<(payload: unknown) => void>>();
  private readonly responders = new Map<string, Responder>();

  /** Answers `event` with the result of `responder`, or with an error code when it throws SocketError. */
  respond(event: string, responder: Responder): void {
    this.responders.set(event, responder);
  }

  request<T>(event: string, payload?: unknown): Promise<T> {
    this.sent.push({ event, payload });
    const responder = this.responders.get(event);
    if (!responder) return Promise.reject(new SocketError('NO_RESPONDER', `No responder for ${event}`));
    try {
      return Promise.resolve(responder(payload) as T);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  on<T>(event: string, handler: (payload: T) => void): () => void {
    const handlers = this.handlers.get(event) ?? new Set();
    handlers.add(handler as (payload: unknown) => void);
    this.handlers.set(event, handlers);
    return () => handlers.delete(handler as (payload: unknown) => void);
  }

  close(): void {
    this.closed = true;
  }

  /** Opens the connection: `connect` reaches the page, then pending promises settle. */
  async connect(): Promise<void> {
    this.emitFromServer('connect');
    await Promise.resolve();
  }

  emitFromServer(event: string, payload?: unknown): void {
    this.handlers.get(event)?.forEach((handler) => handler(payload));
  }
}

/**
 * Replaces window.matchMedia with a screen of the given width (jsdom has none).
 * Understands `(max-width: Npx)` queries. `setWidth` changes the width and
 * tells the listeners whose query result changed.
 */
export function stubScreenWidth(initialWidth: number) {
  let width = initialWidth;
  const lists: { query: string; matches: boolean; listeners: Set<() => void> }[] = [];
  const matches = (query: string) => {
    const max = /\(max-width:\s*([\d.]+)px\)/.exec(query)?.[1];
    return max !== undefined && width <= Number(max);
  };
  vi.stubGlobal('matchMedia', (query: string) => {
    const list = { query, matches: matches(query), listeners: new Set<() => void>() };
    lists.push(list);
    return {
      media: query,
      get matches() {
        return matches(query);
      },
      addEventListener: (_type: 'change', listener: () => void) => list.listeners.add(listener),
      removeEventListener: (_type: 'change', listener: () => void) => list.listeners.delete(listener),
    } as unknown as MediaQueryList;
  });
  return {
    setWidth(next: number) {
      width = next;
      for (const list of lists) {
        const now = matches(list.query);
        if (now === list.matches) continue;
        list.matches = now;
        list.listeners.forEach((listener) => listener());
      }
    },
  };
}
