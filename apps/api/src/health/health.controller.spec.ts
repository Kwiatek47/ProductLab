import { ServiceUnavailableException } from '@nestjs/common';
import { Redis } from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

function createController(options: { databaseUp: boolean; redisUp: boolean }): HealthController {
  const prisma = {
    $queryRaw: () => (options.databaseUp ? Promise.resolve([1]) : Promise.reject(new Error('down'))),
  } as unknown as PrismaService;
  const redis = {
    ping: () => (options.redisUp ? Promise.resolve('PONG') : Promise.reject(new Error('down'))),
  } as unknown as Redis;
  return new HealthController(prisma, redis);
}

describe('HealthController', () => {
  it('returns ok when the database and Redis respond', async () => {
    const controller = createController({ databaseUp: true, redisUp: true });

    await expect(controller.check()).resolves.toEqual({ status: 'ok', database: 'up', redis: 'up' });
  });

  it('returns 503 when the database does not respond', async () => {
    const controller = createController({ databaseUp: false, redisUp: true });

    await expect(controller.check()).rejects.toThrow(
      new ServiceUnavailableException('database: down, redis: up'),
    );
  });

  it('returns 503 when Redis does not respond', async () => {
    const controller = createController({ databaseUp: true, redisUp: false });

    await expect(controller.check()).rejects.toThrow(
      new ServiceUnavailableException('database: up, redis: down'),
    );
  });
});
