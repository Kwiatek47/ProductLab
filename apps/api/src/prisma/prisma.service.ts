import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { requireEnv } from '../env';
import { PrismaClient } from '../generated/prisma/client';

/** One API instance holds at most this many PostgreSQL connections. */
const POOL_MAX_CONNECTIONS = 10;
/** A request waits at most this long for a free connection, then fails. The pg default 0 waits forever. */
const POOL_CONNECTION_TIMEOUT_MS = 5_000;
/** An unused connection closes after this time. */
const POOL_IDLE_TIMEOUT_MS = 30_000;

/** Settings of the PostgreSQL connection pool (a pg `PoolConfig`). */
export function poolConfig(connectionString: string) {
  return {
    connectionString,
    max: POOL_MAX_CONNECTIONS,
    connectionTimeoutMillis: POOL_CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: POOL_IDLE_TIMEOUT_MS,
  };
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg(poolConfig(requireEnv('DATABASE_URL'))) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
