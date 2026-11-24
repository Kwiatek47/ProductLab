import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp, FakeClock, uniqueClientIp } from './test-app';

const password = 'correct horse 42';

/**
 * Spec 001/R10. The test plays the role of nginx in `web`: it sends the
 * `X-Forwarded-For` header that `$proxy_add_x_forwarded_for` builds, where
 * the last address is the client address seen by nginx.
 */
describe('Login rate limit (fake clock, real Redis)', () => {
  const clock = new FakeClock();
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp(clock);
  });

  afterAll(async () => {
    await app.close();
  });

  function loginFrom(forwardedFor: string, body: Record<string, unknown>): request.Test {
    return request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-Forwarded-For', forwardedFor)
      .send(body);
  }

  function wrongLogin(forwardedFor: string): request.Test {
    return loginFrom(forwardedFor, { email: `user-${randomUUID()}@example.com`, password });
  }

  async function registeredEmail(): Promise<string> {
    const email = `user-${randomUUID()}@example.com`;
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, displayName: 'Anna' })
      .expect(201);
    return email;
  }

  async function useUpLimit(forwardedFor: string): Promise<void> {
    for (let attempt = 1; attempt <= 5; attempt++) {
      await wrongLogin(forwardedFor).expect(401);
    }
  }

  it('returns 429 in the common error format on the 6th attempt from one IP within one minute', async () => {
    const email = await registeredEmail();
    const ip = uniqueClientIp();
    await useUpLimit(ip);

    const response = await loginFrom(ip, { email, password }).expect(429);

    expect(response.body).toEqual({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many login attempts',
    });
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('counts attempts of 2 client addresses from web separately', async () => {
    const first = uniqueClientIp();
    const second = uniqueClientIp();
    await useUpLimit(first);

    await wrongLogin(second).expect(401);
    await wrongLogin(first).expect(429);
  });

  it('does not let a client avoid the limit with its own X-Forwarded-For header', async () => {
    const client = uniqueClientIp();

    // nginx keeps the value the client sent and appends the real address.
    for (let attempt = 1; attempt <= 5; attempt++) {
      await wrongLogin(`${uniqueClientIp()}, ${client}`).expect(401);
    }

    await wrongLogin(`${uniqueClientIp()}, ${client}`).expect(429);
  });

  it('counts attempts with an invalid body', async () => {
    const ip = uniqueClientIp();
    for (let attempt = 1; attempt <= 5; attempt++) {
      await loginFrom(ip, { email: 'not-an-email', password }).expect(400);
    }

    await wrongLogin(ip).expect(429);
  });

  it('lets only 5 of 10 parallel attempts from one IP through', async () => {
    const ip = uniqueClientIp();

    const responses = await Promise.all(Array.from({ length: 10 }, () => wrongLogin(ip)));

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429, 429, 429, 429]);
  });

  it('allows one more attempt when the oldest attempt of the last minute becomes one minute old', async () => {
    const ip = uniqueClientIp();
    await wrongLogin(ip).expect(401);
    clock.advance(30_000);
    for (let attempt = 2; attempt <= 5; attempt++) {
      await wrongLogin(ip).expect(401);
    }

    clock.advance(29_999);
    await wrongLogin(ip).expect(429);
    clock.advance(1);
    await wrongLogin(ip).expect(401);
    await wrongLogin(ip).expect(429);
  });
});
