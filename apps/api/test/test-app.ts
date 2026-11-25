import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt } from 'node:crypto';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Clock } from '../src/common/clock';
import { FakeClock } from '../src/common/fake-clock';
import { Random } from '../src/common/random';
import { Timers } from '../src/common/timers';
import { FakeLlmClient } from '../src/llm/fake-llm.client';
import { LlmClient } from '../src/llm/llm.client';
import { FakeSpeechToText, FakeTextToSpeech } from '../src/voice/fake-voice.clients';
import { SpeechToText, TextToSpeech } from '../src/voice/voice.clients';

/** A clock that tests move forward by hand. It also runs the timers of the app. */
export { FakeClock };

/** A random source that always returns the same number. Tests change `value`. */
export class FixedRandom extends Random {
  constructor(public value = 0) {
    super();
  }

  next(): number {
    return this.value;
  }
}

export interface TestOverrides {
  random?: Random;
  /** Default: a new FakeLlmClient. Tests never call the real OpenAI API. */
  llm?: LlmClient;
  /** Default: new fakes. Tests never call the real ElevenLabs API. */
  speechToText?: SpeechToText;
  textToSpeech?: TextToSpeech;
}

/**
 * The whole app with real PostgreSQL and Redis. Pass a clock to control time
 * and `overrides` to replace other sources of change.
 */
export async function createTestApp(
  clock?: Clock,
  overrides: TestOverrides = {},
): Promise<INestApplication<App>> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (clock) {
    builder = builder.overrideProvider(Clock).useValue(clock);
    // Timers follow the fake clock, so tests move time instead of sleeping.
    if (clock instanceof FakeClock) builder = builder.overrideProvider(Timers).useValue(clock);
  }
  if (overrides.random) {
    builder = builder.overrideProvider(Random).useValue(overrides.random);
  }
  builder = builder.overrideProvider(LlmClient).useValue(overrides.llm ?? new FakeLlmClient());
  builder = builder.overrideProvider(SpeechToText).useValue(overrides.speechToText ?? new FakeSpeechToText());
  builder = builder.overrideProvider(TextToSpeech).useValue(overrides.textToSpeech ?? new FakeTextToSpeech());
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
