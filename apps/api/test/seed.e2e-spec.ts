import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { SEED_TASKS, seedTasks } from '../src/catalog/seed-tasks';
import { PrismaService } from '../src/prisma/prisma.service';
import { runSeed } from '../src/seed';
import { createTestApp } from './test-app';
import { registerUser } from './users';

describe('Seed (real PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  async function emailOf(id: string): Promise<string> {
    return (await prisma.user.findUniqueOrThrow({ where: { id } })).email;
  }

  async function roleOf(id: string): Promise<string> {
    return (await prisma.user.findUniqueOrThrow({ where: { id } })).role;
  }

  it('gives the user with the ADMIN_EMAIL address the ADMIN role, in any letter case', async () => {
    const future = await registerUser(app);
    const other = await registerUser(app);

    await runSeed(prisma, { ADMIN_EMAIL: (await emailOf(future.id)).toUpperCase() });

    expect(await roleOf(future.id)).toBe('ADMIN');
    expect(await roleOf(other.id)).toBe('USER');
  });

  it('keeps the ADMIN role when it runs again', async () => {
    const admin = await registerUser(app);
    const env = { ADMIN_EMAIL: await emailOf(admin.id) };

    await runSeed(prisma, env);
    await runSeed(prisma, env);

    expect(await roleOf(admin.id)).toBe('ADMIN');
  });

  it('does not add a seed task again after an admin renamed it', async () => {
    await seedTasks(prisma);
    const original = SEED_TASKS[0]!.title;
    const task = await prisma.task.findFirstOrThrow({ where: { title: original } });
    const renamed = `${original} (zmiana ${task.id.slice(0, 8)})`;
    await prisma.task.update({ where: { id: task.id }, data: { title: renamed } });

    try {
      const added = await seedTasks(prisma);

      expect(added).toBe(0);
      expect(await prisma.task.count({ where: { title: original } })).toBe(0);
    } finally {
      await prisma.task.deleteMany({ where: { title: original, id: { not: task.id }, sessions: { none: {} } } });
      await prisma.task.update({ where: { id: task.id }, data: { title: original } });
    }
  });

  it('marks a seed task from before seed keys existed instead of adding it again', async () => {
    await seedTasks(prisma);
    const seedKey = SEED_TASKS[1]!.title;
    await prisma.task.update({ where: { seedKey }, data: { seedKey: null } });

    const added = await seedTasks(prisma);

    expect(added).toBe(0);
    expect(await prisma.task.count({ where: { title: seedKey } })).toBe(1);
    expect(await prisma.task.findUnique({ where: { seedKey } })).not.toBeNull();
  });

  it('changes no role without ADMIN_EMAIL or when no user has that address', async () => {
    const user = await registerUser(app);

    await runSeed(prisma, {});
    await runSeed(prisma, { ADMIN_EMAIL: '' });
    await runSeed(prisma, { ADMIN_EMAIL: 'nobody-registered@example.com' });

    expect(await roleOf(user.id)).toBe('USER');
    expect(await prisma.user.count({ where: { email: 'nobody-registered@example.com' } })).toBe(0);
  });
});
