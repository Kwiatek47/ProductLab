import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthService } from '../src/auth/auth.service';
import { createTestApp } from './test-app';

describe('WebSocket login check (real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;
  let url: string;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(async () => {
    await app.close();
  });

  function connect(cookie?: string): Socket {
    const socket = io(url, {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    sockets.push(socket);
    return socket;
  }

  function connected(socket: Socket): Promise<void> {
    return new Promise((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
  }

  function refused(socket: Socket): Promise<Error & { data?: unknown }> {
    return new Promise((resolve, reject) => {
      socket.once('connect', () => reject(new Error('The connection was accepted')));
      socket.once('connect_error', resolve);
    });
  }

  async function registeredCookie(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: `user-${randomUUID()}@example.com`, password: 'correct horse 42', displayName: 'Anna' })
      .expect(201);
    const setCookie = (response.headers['set-cookie'] as unknown as string[])[0] ?? '';
    return setCookie.split(';')[0] ?? '';
  }

  it('refuses a connection without a cookie', async () => {
    const error = await refused(connect());

    expect(error.data).toEqual({ code: 'UNAUTHORIZED', message: 'Login required' });
  });

  it('refuses a connection with a cookie of an unknown login session', async () => {
    const error = await refused(connect('productlab_session=unknown'));

    expect(error.data).toEqual({ code: 'UNAUTHORIZED', message: 'Login required' });
  });

  it('refuses a connection with a generic error when the login check fails, without the internal message', async () => {
    const cookie = await registeredCookie();
    const spy = jest
      .spyOn(app.get(AuthService), 'authenticate')
      .mockRejectedValueOnce(new Error('Redis connection to 10.0.0.7:6379 failed'));

    try {
      const error = await refused(connect(cookie));

      expect(error.message).toBe('Internal server error');
      expect(error.data).toEqual({ code: 'INTERNAL_ERROR', message: 'Internal server error' });
    } finally {
      spy.mockRestore();
    }
  });

  it('accepts a connection with a valid login cookie', async () => {
    const cookie = await registeredCookie();

    await expect(connected(connect(cookie))).resolves.toBeUndefined();
  });

  it('closes the open connections of a login session after logout', async () => {
    const cookie = await registeredCookie();
    const socket = connect(cookie);
    await connected(socket);
    const otherSocket = connect(await registeredCookie());
    await connected(otherSocket);
    const closed = new Promise<string>((resolve) => socket.once('disconnect', resolve));

    await request(app.getHttpServer()).post('/api/auth/logout').set('Cookie', cookie).expect(204);

    expect(await closed).toBe('io server disconnect');
    expect(otherSocket.connected).toBe(true);
  });
});
