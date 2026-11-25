import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, onUnauthorized } from './api';

const user = { id: 'u1', email: 'ala@example.com', displayName: 'Ala', role: 'USER', defaultLanguage: 'PL' };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api login sessions', () => {
  it('ignores a 401 of a request that started before the current login (T27 race seen in CI)', async () => {
    let answerOld!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/auth/logout') return Promise.resolve(new Response(null, { status: 204 }));
        if (url === '/api/auth/login') return Promise.resolve(json(200, user));
        return new Promise<Response>((resolve) => (answerOld = resolve));
      }),
    );
    const unauthorized = vi.fn();
    const stop = onUnauthorized(unauthorized);

    await api.logout();
    // A request of the old page starts after the logout ended, before the page switched to login.
    const old = api.progress().catch((error: unknown) => error);
    await api.login({ email: user.email, password: 'correct horse 42' });
    answerOld(json(401, { statusCode: 401, error: 'Unauthorized', message: 'Unauthorized' }));
    await old;

    expect(unauthorized).not.toHaveBeenCalled();
    stop();
  });

  it('still reports a 401 of a request that started under the current login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json(401, { statusCode: 401, error: 'Unauthorized', message: 'Unauthorized' }))),
    );
    const unauthorized = vi.fn();
    const stop = onUnauthorized(unauthorized);

    await api.progress().catch(() => undefined);

    expect(unauthorized).toHaveBeenCalledTimes(1);
    stop();
  });
});
