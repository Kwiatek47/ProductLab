/** Name of the login cookie. It holds only the login session id (spec 001/R4). */
export const LOGIN_COOKIE = 'productlab_session';

/** Lifetime of a login session without a request: 7 days (spec 001/R4). */
export const LOGIN_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

const flags = 'Path=/; HttpOnly; Secure; SameSite=Lax';

/** Set-Cookie value that stores the login session id in the browser. */
export function loginCookie(loginSessionId: string): string {
  return `${LOGIN_COOKIE}=${loginSessionId}; Max-Age=${LOGIN_SESSION_TTL_SECONDS}; ${flags}`;
}

/** Set-Cookie value that removes the login cookie. */
export function clearedLoginCookie(): string {
  return `${LOGIN_COOKIE}=; Max-Age=0; ${flags}`;
}

/**
 * Reads the login session id from a Cookie header. Used by the REST guard
 * and by the WebSocket handshake (`socket.handshake.headers.cookie`).
 */
export function readLoginSessionId(cookieHeader: string | undefined): string | undefined {
  for (const part of (cookieHeader ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === LOGIN_COOKIE) {
      const value = part.slice(separator + 1).trim();
      return value || undefined;
    }
  }
  return undefined;
}
