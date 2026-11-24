import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './test-app';
import { registerUser, TestUser } from './users';

/**
 * Admin user list and role changes (spec 002/R8). Suites share one database:
 * this suite changes the roles of its own users only, and deletes them at the end.
 */
describe('Admin users and roles (real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: TestUser;
  let user: TestUser;
  const ownUserIds: string[] = [];

  /** Registers a user that `afterAll` deletes again. */
  async function newUser(role: 'USER' | 'ADMIN' = 'USER'): Promise<TestUser> {
    const created = await registerUser(app);
    ownUserIds.push(created.id);
    if (role === 'ADMIN') await prisma.user.update({ where: { id: created.id }, data: { role } });
    return created;
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await newUser('ADMIN');
    user = await newUser();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: ownUserIds } } });
    await app.close();
  });

  function changeRole(id: string, body: unknown, cookie = admin.cookie): request.Test {
    return request(app.getHttpServer()).put(`/api/users/${id}/role`).set('Cookie', cookie).send(body as object);
  }

  async function roleOf(id: string): Promise<string | undefined> {
    return (await prisma.user.findUnique({ where: { id } }))?.role;
  }

  describe('GET /api/users', () => {
    function listUsers(query: string, cookie = admin.cookie): request.Test {
      return request(app.getHttpServer()).get(`/api/users${query}`).set('Cookie', cookie);
    }

    /** Every user on every page, as the admin sees them. */
    async function allUsers(): Promise<{ id: string }[]> {
      const items: { id: string }[] = [];
      for (let page = 1; ; page += 1) {
        const body = (await listUsers(`?page=${page}&limit=100`).expect(200)).body as {
          items: { id: string }[];
          total: number;
        };
        items.push(...body.items);
        if (body.items.length === 0 || items.length >= body.total) return items;
      }
    }

    it('lists users with role, created date and session count, oldest first, without session content', async () => {
      const withSession = await newUser();
      // A seed task: other suites delete their own tasks, and a session here would keep them.
      const task = await prisma.task.findFirstOrThrow({ where: { seedKey: { not: null } } });
      await prisma.session.create({
        data: {
          userId: withSession.id,
          taskId: task.id,
          mode: 'SYSTEM_DESIGN',
          level: task.level,
          language: 'PL',
          liveNotes: true,
          status: 'ABANDONED',
          definitionVersion: 'test',
        },
      });

      const items = await allUsers();

      const ids = items.map((item) => item.id);
      expect(ids.indexOf(admin.id)).toBeLessThan(ids.indexOf(withSession.id));
      expect(items.find((item) => item.id === withSession.id)).toEqual({
        id: withSession.id,
        email: withSession.email,
        displayName: 'Anna Nowak',
        role: 'USER',
        createdAt: expect.any(String) as unknown,
        sessionCount: 1,
      });
      expect(items.find((item) => item.id === admin.id)).toMatchObject({ role: 'ADMIN', sessionCount: 0 });
    });

    it('returns the requested page and the total', async () => {
      const total = await prisma.user.count();

      const response = await listUsers('?page=2&limit=1').expect(200);

      expect(response.body).toMatchObject({ page: 2, limit: 1, total: expect.any(Number) as unknown });
      expect((response.body as { items: unknown[] }).items).toHaveLength(1);
      expect((response.body as { total: number }).total).toBeGreaterThanOrEqual(total);
      const first = await listUsers('').expect(200);
      expect(first.body).toMatchObject({ page: 1, limit: 20 });
    });

    it('returns 400 with one details entry per bad query parameter', async () => {
      const response = await listUsers('?page=0&limit=101&role=ADMIN').expect(400);

      expect(
        (response.body as { details: { field: string }[] }).details.map((detail) => detail.field).sort(),
      ).toEqual(['limit', 'page', 'role']);
    });

    it('returns 403 for a USER and 401 without login', async () => {
      const response = await listUsers('', user.cookie).expect(403);
      expect(response.body).toEqual({ statusCode: 403, error: 'Forbidden', message: 'Role ADMIN required' });
      await request(app.getHttpServer()).get('/api/users').expect(401);
    });
  });

  describe('PUT /api/users/:id/role', () => {
    it('lets an admin give another user the ADMIN role and take it back (200)', async () => {
      const other = await newUser();

      const promoted = await changeRole(other.id, { role: 'ADMIN' }).expect(200);

      expect(promoted.body).toEqual({
        id: other.id,
        email: other.email,
        displayName: 'Anna Nowak',
        role: 'ADMIN',
        createdAt: expect.any(String) as unknown,
        sessionCount: 0,
      });
      expect(await roleOf(other.id)).toBe('ADMIN');

      await changeRole(other.id, { role: 'USER' }).expect(200);
      expect(await roleOf(other.id)).toBe('USER');
    });

    it('returns 409 when an admin changes their own role, and keeps the role', async () => {
      const response = await changeRole(admin.id, { role: 'USER' }).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: 'An admin cannot change their own role',
      });
      expect(await roleOf(admin.id)).toBe('ADMIN');
    });

    it('returns 403 for a USER, before the body and the user are checked, and changes nothing', async () => {
      const other = await newUser();

      for (const [id, body] of [
        [other.id, { role: 'ADMIN' }],
        [user.id, { role: 'ADMIN' }],
        [other.id, { role: 'OWNER' }],
        ['no-such-user', { role: 'ADMIN' }],
      ] as const) {
        const response = await changeRole(id, body, user.cookie).expect(403);
        expect(response.body).toEqual({ statusCode: 403, error: 'Forbidden', message: 'Role ADMIN required' });
      }
      expect(await roleOf(other.id)).toBe('USER');
      expect(await roleOf(user.id)).toBe('USER');
    });

    it.each([
      ['an unknown role', { role: 'OWNER' }, 'role', 'must be USER or ADMIN'],
      ['no role', {}, 'role', 'must be USER or ADMIN'],
      ['an unknown field', { role: 'ADMIN', email: 'x@example.com' }, 'email', 'is not allowed'],
    ])('returns 400 for %s', async (_case, body, field, message) => {
      const other = await newUser();

      const response = await changeRole(other.id, body).expect(400);

      expect(response.body).toMatchObject({ statusCode: 400, details: [{ field, message }] });
      expect(await roleOf(other.id)).toBe('USER');
    });

    it('returns 404 for an unknown user', async () => {
      const response = await changeRole('00000000-0000-4000-8000-000000000000', { role: 'ADMIN' }).expect(404);

      expect(response.body).toEqual({ statusCode: 404, error: 'Not Found', message: 'User not found' });
    });

    it('lets only one of two admins who take the role from each other at the same time succeed', async () => {
      for (let round = 0; round < 5; round += 1) {
        const first = await newUser('ADMIN');
        const second = await newUser('ADMIN');

        const answers = await Promise.all([
          changeRole(second.id, { role: 'USER' }, first.cookie),
          changeRole(first.id, { role: 'USER' }, second.cookie),
        ]);

        expect(answers.map((answer) => answer.status).sort()).toEqual([200, 403]);
        expect([await roleOf(first.id), await roleOf(second.id)].sort()).toEqual(['ADMIN', 'USER']);
      }
    });

    it('returns 401 without login', async () => {
      await request(app.getHttpServer()).put(`/api/users/${user.id}/role`).send({ role: 'ADMIN' }).expect(401);
    });
  });
});
