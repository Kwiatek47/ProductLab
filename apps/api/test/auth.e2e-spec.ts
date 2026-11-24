import { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { loginSessionKey } from '../src/auth/login-session.store';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { createTestApp, FakeClock, uniqueClientIp } from './test-app';

const sevenDaysInSeconds = 7 * 24 * 60 * 60;

const password = 'correct horse 42';

function uniqueEmail(): string {
  return `user-${randomUUID()}@example.com`;
}

function loginCookie(response: request.Response): string {
  const setCookie = response.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = setCookie?.find((value) => value.startsWith('productlab_session='));
  if (!cookie) {
    throw new Error('The response has no login cookie');
  }
  return cookie.split(';')[0] ?? '';
}

function loginSessionIdOf(cookie: string): string {
  return cookie.slice('productlab_session='.length);
}

/** Collects everything the app writes to stdout and stderr while `action` runs. */
async function captureOutput(action: () => Promise<unknown>): Promise<string> {
  const chunks: string[] = [];
  const spies = [process.stdout, process.stderr].map((stream) =>
    jest.spyOn(stream, 'write').mockImplementation((chunk: string | Uint8Array) => {
      chunks.push(String(chunk));
      return true;
    }),
  );
  try {
    await action();
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
  return chunks.join('');
}

describe('Account (real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  function register(body: Record<string, unknown>): request.Test {
    return request(app.getHttpServer()).post('/api/auth/register').send(body);
  }

  function login(body: Record<string, unknown>): request.Test {
    return request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-Forwarded-For', uniqueClientIp())
      .send(body);
  }

  function me(cookie?: string): request.Test {
    const test = request(app.getHttpServer()).get('/api/auth/me');
    return cookie ? test.set('Cookie', cookie) : test;
  }

  /** Registers a new user and returns the email and the login cookie. */
  async function registeredUser(): Promise<{ email: string; cookie: string }> {
    const email = uniqueEmail();
    const response = await register({ email, password, displayName: 'Anna Nowak' }).expect(201);
    return { email, cookie: loginCookie(response) };
  }

  describe('POST /api/auth/register', () => {
    it('returns 201 with the login cookie, and me returns role USER and language PL', async () => {
      const email = uniqueEmail();

      const response = await register({ email, password, displayName: 'Anna Nowak' }).expect(201);

      const me = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Cookie', loginCookie(response))
        .expect(200);
      expect(me.body).toEqual({
        id: expect.any(String) as string,
        email,
        displayName: 'Anna Nowak',
        role: 'USER',
        defaultLanguage: 'PL',
      });
    });

    it('returns 409 when the email exists in another letter case', async () => {
      const email = uniqueEmail();
      await register({ email, password, displayName: 'Anna' }).expect(201);

      const response = await register({ email: email.toUpperCase(), password, displayName: 'Ola' });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: 'Email is already taken',
      });
    });

    it.each([
      ['an invalid email', { email: 'not-an-email' }, 'email'],
      ['a 7-character password', { password: 'x'.repeat(7) }, 'password'],
      ['a 73-character password', { password: 'x'.repeat(73) }, 'password'],
      ['an empty display name', { displayName: '' }, 'displayName'],
      ['a 41-character display name', { displayName: 'x'.repeat(41) }, 'displayName'],
      ['a display name of only spaces', { displayName: '   ' }, 'displayName'],
      ['an unknown field', { role: 'ADMIN' }, 'role'],
    ])('returns 400 with one details entry for %s', async (_case, change, field) => {
      const body = { email: uniqueEmail(), password, displayName: 'Anna', ...change };

      const response = await register(body).expect(400);

      expect(response.body).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Validation failed',
        details: [{ field, message: expect.any(String) as string }],
      });
    });

    it('returns one details entry per bad field', async () => {
      const response = await register({ email: 'bad', password: 'short', displayName: 'Anna' }).expect(
        400,
      );

      expect(response.body).toMatchObject({
        details: [
          { field: 'email', message: 'must be an email' },
          { field: 'password', message: 'must have 8 to 72 characters' },
        ],
      });
    });
  });

  describe('passwords', () => {
    it('stores only an argon2 hash and never writes the password to the logs', async () => {
      const email = uniqueEmail();
      const secret = `secret-${randomUUID()}`;

      const output = await captureOutput(async () => {
        await register({ email, password: secret, displayName: 'Anna' }).expect(201);
        await login({ email, password: secret }).expect(200);
        await login({ email, password: `${secret}-wrong` }).expect(401);
      });

      const user = await app.get(PrismaService).user.findUniqueOrThrow({ where: { email } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.passwordHash).not.toContain(secret);
      expect(output).not.toContain(secret);
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns 200 with the user and a login cookie', async () => {
      const { email } = await registeredUser();

      const response = await login({ email: email.toUpperCase(), password }).expect(200);

      expect(response.body).toMatchObject({ email, role: 'USER' });
      await me(loginCookie(response)).expect(200);
    });

    it('returns the same 401 body for a wrong password and an unknown email', async () => {
      const { email } = await registeredUser();

      const wrongPassword = await login({ email, password: 'wrong password' }).expect(401);
      const unknownEmail = await login({ email: uniqueEmail(), password }).expect(401);

      expect(wrongPassword.body).toEqual({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Wrong email or password',
      });
      expect(unknownEmail.body).toEqual(wrongPassword.body);
    });

    it('sets the cookie with HttpOnly, Secure and SameSite=Lax and stores the login session in Redis', async () => {
      const { email } = await registeredUser();

      const response = await login({ email, password }).expect(200);

      const setCookie = (response.headers['set-cookie'] as unknown as string[])[0] ?? '';
      expect(setCookie).toMatch(/HttpOnly/);
      expect(setCookie).toMatch(/Secure/);
      expect(setCookie).toMatch(/SameSite=Lax/);
      const id = loginSessionIdOf(loginCookie(response));
      expect(await app.get<Redis>(REDIS).exists(loginSessionKey(id))).toBe(1);
    });

    it('replaces the login session when the request has the cookie of an existing one', async () => {
      const { email, cookie: oldCookie } = await registeredUser();

      const response = await login({ email, password }).set('Cookie', oldCookie).expect(200);

      const newCookie = loginCookie(response);
      expect(newCookie).not.toEqual(oldCookie);
      await me(oldCookie).expect(401);
      await me(newCookie).expect(200);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('deletes the login session, so the old cookie returns 401', async () => {
      const { cookie } = await registeredUser();

      const response = await request(app.getHttpServer())
        .post('/api/auth/logout')
        .set('Cookie', cookie)
        .expect(204);

      const setCookie = (response.headers['set-cookie'] as unknown as string[])[0] ?? '';
      expect(setCookie).toMatch(/^productlab_session=;.*Max-Age=0/);
      expect(await app.get<Redis>(REDIS).exists(loginSessionKey(loginSessionIdOf(cookie)))).toBe(0);
      await me(cookie).expect(401);
    });

    it('returns 204 without a cookie', async () => {
      await request(app.getHttpServer()).post('/api/auth/logout').expect(204);
    });
  });

  describe('protected endpoints', () => {
    it('return 401 in the common error format without a cookie', async () => {
      const response = await me().expect(401);

      expect(response.body).toEqual({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Login required',
      });
    });

    it('return 401 with a cookie of an unknown login session', async () => {
      await me('productlab_session=unknown').expect(401);
    });

    it('GET /api/health works without a cookie', async () => {
      await request(app.getHttpServer()).get('/api/health').expect(200);
    });
  });
});

describe('Login session lifetime (fake clock, real Redis)', () => {
  const clock = new FakeClock();
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp(clock);
  });

  afterAll(async () => {
    await app.close();
  });

  async function registeredCookie(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: uniqueEmail(), password, displayName: 'Anna' })
      .expect(201);
    return loginCookie(response);
  }

  function ttlOf(cookie: string): Promise<number> {
    return app.get<Redis>(REDIS).ttl(loginSessionKey(loginSessionIdOf(cookie)));
  }

  it('lives 7 days after login, and an authenticated request resets it to 7 days', async () => {
    const cookie = await registeredCookie();
    expect(await ttlOf(cookie)).toBeGreaterThan(sevenDaysInSeconds - 5);

    await app.get<Redis>(REDIS).expire(loginSessionKey(loginSessionIdOf(cookie)), 60);
    const response = await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', cookie);

    expect(response.status).toBe(200);
    expect(await ttlOf(cookie)).toBeGreaterThan(sevenDaysInSeconds - 5);
    const setCookie = (response.headers['set-cookie'] as unknown as string[])[0] ?? '';
    expect(setCookie).toMatch(new RegExp(`Max-Age=${sevenDaysInSeconds}`));
  });

  it('returns 401 after 7 days without a request', async () => {
    const cookie = await registeredCookie();

    clock.advance(7 * 24 * 60 * 60 * 1000);

    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });

  it('stays valid when each request comes less than 7 days after the last one', async () => {
    const cookie = await registeredCookie();
    const sixDays = 6 * 24 * 60 * 60 * 1000;

    clock.advance(sixDays);
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', cookie).expect(200);
    clock.advance(sixDays);

    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', cookie).expect(200);
  });
});
