import { clearedLoginCookie, loginCookie, readLoginSessionId } from './login-cookie';

describe('login cookie', () => {
  it('reads the login session id among other cookies', () => {
    expect(readLoginSessionId('theme=dark; productlab_session=abc123; lang=pl')).toBe('abc123');
  });

  it('returns undefined without a Cookie header, without the cookie or with an empty value', () => {
    expect(readLoginSessionId(undefined)).toBeUndefined();
    expect(readLoginSessionId('theme=dark')).toBeUndefined();
    expect(readLoginSessionId('productlab_session=')).toBeUndefined();
  });

  it('is HttpOnly, Secure and SameSite=Lax and lives 7 days', () => {
    expect(loginCookie('abc123')).toBe(
      'productlab_session=abc123; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax',
    );
  });

  it('is removed with Max-Age=0', () => {
    expect(clearedLoginCookie()).toBe(
      'productlab_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax',
    );
  });
});
