import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';

/** The password of every user that `registerUser` creates. */
export const TEST_PASSWORD = 'correct horse 42';

export interface TestUser {
  id: string;
  email: string;
  cookie: string;
}

/** Registers a new user and returns its id and login cookie (`name=value`). */
export async function registerUser(app: INestApplication<App>): Promise<TestUser> {
  const email = `user-${randomUUID()}@example.com`;
  const response = await request(app.getHttpServer())
    .post('/api/auth/register')
    .send({ email, password: TEST_PASSWORD, displayName: 'Anna Nowak' })
    .expect(201);
  const setCookie = (response.headers['set-cookie'] as unknown as string[])[0] ?? '';
  return { id: (response.body as { id: string }).id, email, cookie: setCookie.split(';')[0] ?? '' };
}
