import {
  applyDecorators,
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  Type,
  UseGuards,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import { FieldError } from './http-exception.filter';

/**
 * Validates every REST body with the class-validator rules of its DTO.
 * Fields that are not in the DTO are rejected. The 400 answer has one
 * `details` entry per bad field. With `transform`, the handler gets the
 * DTO instance, so query strings become numbers or lists (see `@Type`).
 */
export function createValidationPipe(options: { transform?: boolean } = {}): ValidationPipe {
  return new ValidationPipe({
    transform: options.transform ?? false,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errors) =>
      new BadRequestException({ message: 'Validation failed', details: toFieldErrors(errors) }),
  });
}

export function toFieldErrors(errors: ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const constraints = error.constraints ?? {};
    if (constraints.whitelistValidation) {
      return [{ field, message: 'is not allowed' }];
    }
    const message = Object.values(constraints)[0];
    const own = message ? [{ field, message }] : [];
    return [...own, ...toFieldErrors(error.children ?? [], field)];
  });
}

/**
 * For an endpoint that takes no body or no query. Every field sent there is
 * rejected with 400, one `details` entry per field, as an unknown DTO field.
 */
export function NoInput(...parts: ('body' | 'query')[]): MethodDecorator & ClassDecorator {
  return applyDecorators(UseGuards(...parts.map(noInputGuard)));
}

function noInputGuard(part: 'body' | 'query'): Type<CanActivate> {
  @Injectable()
  class NoInputGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const value: unknown = context.switchToHttp().getRequest<Partial<Record<'body' | 'query', unknown>>>()[part];
      if (value === undefined || value === null) return true;
      if (typeof value !== 'object' || Array.isArray(value)) {
        throw new BadRequestException({ message: 'Validation failed', details: [{ field: part, message: 'must be empty' }] });
      }
      const fields = Object.keys(value);
      if (fields.length === 0) return true;
      throw new BadRequestException({
        message: 'Validation failed',
        details: fields.map((field) => ({ field, message: 'is not allowed' })),
      });
    }
  }
  return NoInputGuard;
}
