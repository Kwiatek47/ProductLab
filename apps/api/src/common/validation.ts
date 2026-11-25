import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';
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
