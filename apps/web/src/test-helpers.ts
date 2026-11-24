import { vi } from 'vitest';
import type { User } from './api';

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

type Route = () => Response;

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
