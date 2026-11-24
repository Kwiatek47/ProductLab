import { plainToInstance } from 'class-transformer';
import { IsString, Length, Matches, validate } from 'class-validator';
import { toFieldErrors } from '../common/validation';
import { WsError } from './ws-error';

/** Payload of `session:join`. */
export class JoinSessionDto {
  @IsString({ message: 'must be a string' })
  @Length(1, 100, { message: 'must have 1 to 100 characters' })
  sessionId!: string;
}

/** Payload of `message:send` (spec 005/R3). */
export class SendMessageDto {
  @IsString({ message: 'must be a string' })
  @Length(1, 2000, { message: 'must have 1 to 2000 characters' })
  @Matches(/\S/, { message: 'must not be blank' })
  text!: string;
}

/** Validates the payload of an event that has none: nothing or an empty object. Throws VALIDATION_FAILED. */
export function validateNoPayload(payload: unknown): void {
  if (payload === undefined || payload === null) return;
  if (typeof payload === 'object' && !Array.isArray(payload) && Object.keys(payload).length === 0) return;
  throw new WsError('VALIDATION_FAILED', 'This event has no payload');
}

/**
 * Validates a WebSocket payload with the same rules as REST: the DTO rules,
 * and unknown fields are rejected. Throws VALIDATION_FAILED.
 */
export async function validatePayload<T extends object>(type: new () => T, payload: unknown): Promise<T> {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new WsError('VALIDATION_FAILED', 'Payload must be an object');
  }
  const instance = plainToInstance(type, payload);
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length > 0) {
    const fields = toFieldErrors(errors).map((error) => `${error.field} ${error.message}`);
    throw new WsError('VALIDATION_FAILED', fields.join('; '));
  }
  return instance;
}
