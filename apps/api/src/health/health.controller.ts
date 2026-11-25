import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { Redis } from 'ioredis';
import { Public } from '../auth/auth.decorators';
import { NoInput } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';

type DependencyStatus = 'up' | 'down';

export interface HealthResponse {
  status: 'ok';
  database: DependencyStatus;
  redis: DependencyStatus;
}

/** Used by Docker health checks and the CI smoke test. Contract: docs/api.md. */
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  @NoInput('query')
  async check(): Promise<HealthResponse> {
    const [database, redis] = await Promise.all([
      statusOf(() => this.prisma.$queryRaw`SELECT 1`),
      statusOf(() => this.redis.ping()),
    ]);
    if (database === 'down' || redis === 'down') {
      throw new ServiceUnavailableException(`database: ${database}, redis: ${redis}`);
    }
    return { status: 'ok', database, redis };
  }
}

async function statusOf(check: () => Promise<unknown>): Promise<DependencyStatus> {
  try {
    await check();
    return 'up';
  } catch {
    return 'down';
  }
}
