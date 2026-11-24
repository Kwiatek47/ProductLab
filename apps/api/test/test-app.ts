import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt } from 'node:crypto';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Clock } from '../src/common/clock';

/** A clock that tests move forward by hand. */
export class FakeClock implements Clock {
  private current = Date.parse('2026-11-24T10:00:00Z');

  now(): number {
    return this.current;
  }

  advance(milliseconds: number): void {
    this.current += milliseconds;
  }
}

/** The whole app with real PostgreSQL and Redis. Pass a clock to control time. */
export async function createTestApp(clock?: Clock): Promise<INestApplication<App>> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (clock) {
    builder = builder.overrideProvider(Clock).useValue(clock);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}

/**
 * A client address for the `X-Forwarded-For` header that no other test uses.
 * Login allows 5 attempts per minute per address (spec 001/R10), so tests
 * that log in send one of these to stay independent of each other.
 */
export function uniqueClientIp(): string {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
}
