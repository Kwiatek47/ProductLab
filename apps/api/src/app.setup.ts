import { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { createValidationPipe } from './common/validation';

/** Settings shared by main.ts and the integration tests. */
export function configureApp(app: INestApplication): void {
  // nginx in `web` appends the client address it sees to X-Forwarded-For.
  // Trust only that last entry, never a value the client sent (spec 001/R10).
  // The app always runs on the Express platform.
  (app as NestExpressApplication).set('trust proxy', 1);
  // Do not tell clients which framework runs the server.
  (app as NestExpressApplication).disable('x-powered-by');
  app.setGlobalPrefix('api');
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();
}
