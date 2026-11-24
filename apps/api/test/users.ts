import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';

export interface TestUser {
  id: string;
  cookie: string;
}

/** Registers a new user and returns its id and login cookie (`name=value`). */
export async function registerUser(app: INestApplication<App>): Promise<TestUser> {
  const response = await request(app.getHttpServer())
    .post('/api/auth/register')
    .send({ email: `user-${randomUUID()}@example.com`, password: 'correct horse 42', displayName: 'Anna Nowak' })
    .expect(201);
  const setCookie = (response.headers['set-cookie'] as unknown as string[])[0] ?? '';
  return { id: (response.body as { id: string }).id, cookie: setCookie.split(';')[0] ?? '' };
}
