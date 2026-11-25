import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { LEVELS, MODES } from '../src/catalog/definitions';
import { SEED_TASKS, seedTasks } from '../src/catalog/seed-tasks';
import { PrismaService } from '../src/prisma/prisma.service';
import { anyString } from './matchers';
import { createTestApp } from './test-app';

describe('Catalog (real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/modes', () => {
    it('returns the modes with phases in order, 900 seconds per phase, the total time and the levels without login', async () => {
      const response = await request(app.getHttpServer()).get('/api/modes').expect(200);

      expect(response.body).toEqual({
        definitionVersion: anyString,
        modes: [
          {
            key: 'PRODUCT_DECOMPOSITION',
            name: 'Product Decomposition',
            phases: [
              { key: 'product_sense', name: 'Product sense', timeLimitSeconds: 900 },
              { key: 'ui', name: 'Projekt interfejsu', timeLimitSeconds: 900 },
              { key: 'system_design', name: 'Projekt systemu', timeLimitSeconds: 900 },
            ],
            totalSeconds: 2700,
          },
          {
            key: 'PRODUCT_SENSE',
            name: 'Product Sense',
            phases: [{ key: 'product_sense', name: 'Product sense', timeLimitSeconds: 900 }],
            totalSeconds: 900,
          },
          {
            key: 'SYSTEM_DESIGN',
            name: 'System Design',
            phases: [{ key: 'system_design', name: 'Projekt systemu', timeLimitSeconds: 900 }],
            totalSeconds: 900,
          },
        ],
        levels: ['JUNIOR', 'MID', 'SENIOR'],
      });
    });
  });

  describe('seed', () => {
    it('gives every mode and level in code at least 2 active tasks, and a second run adds no rows', async () => {
      const prisma = app.get(PrismaService);

      await seedTasks(prisma);
      const countAfterFirstRun = await prisma.task.count();
      const added = await seedTasks(prisma);

      expect(added).toBe(0);
      expect(await prisma.task.count()).toBe(countAfterFirstRun);
      for (const mode of MODES) {
        for (const level of LEVELS) {
          const active = await prisma.task.count({
            where: { archived: false, level, modes: { has: mode.key } },
          });
          expect({ mode: mode.key, level, active: active >= 2 }).toEqual({
            mode: mode.key,
            level,
            active: true,
          });
        }
      }
    });

    it('gives every seed task 1 to 10 expected topics and 3 to 4 planned requirements', () => {
      for (const task of SEED_TASKS) {
        expect(task.expectedTopics.length).toBeGreaterThanOrEqual(1);
        expect(task.expectedTopics.length).toBeLessThanOrEqual(10);
        expect(task.plannedRequirements.length).toBeGreaterThanOrEqual(3);
        expect(task.plannedRequirements.length).toBeLessThanOrEqual(4);
      }
    });
  });
});
