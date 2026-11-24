import { plainToInstance, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDefined,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
  validate,
} from 'class-validator';
import { BOARD_LIMITS } from '../sessions/board';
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

const idRule = () => Length(1, BOARD_LIMITS.id, { message: `must have 1 to ${BOARD_LIMITS.id} characters` });
const textRule = () => MaxLength(BOARD_LIMITS.text, { message: `must have at most ${BOARD_LIMITS.text} characters` });
const finite = { allowNaN: false, allowInfinity: false };

export class BoardPositionDto {
  @IsNumber(finite, { message: 'must be a number' })
  x!: number;

  @IsNumber(finite, { message: 'must be a number' })
  y!: number;
}

/** Fields of a node. T14 adds `title` and `blocks` for a UI screen. */
export class BoardNodeDataDto {
  @IsString({ message: 'must be a string' })
  @textRule()
  text!: string;
}

export class BoardNodeDto {
  @IsString({ message: 'must be a string' })
  @idRule()
  id!: string;

  @IsString({ message: 'must be a string' })
  @idRule()
  type!: string;

  @IsDefined({ message: 'is required' })
  @ValidateNested()
  @Type(() => BoardPositionDto)
  position!: BoardPositionDto;

  @IsDefined({ message: 'is required' })
  @ValidateNested()
  @Type(() => BoardNodeDataDto)
  data!: BoardNodeDataDto;
}

export class BoardEdgeDto {
  @IsString({ message: 'must be a string' })
  @idRule()
  id!: string;

  @IsString({ message: 'must be a string' })
  @idRule()
  source!: string;

  @IsString({ message: 'must be a string' })
  @idRule()
  target!: string;

  @IsOptional()
  @IsString({ message: 'must be a string' })
  @textRule()
  label?: string;
}

/**
 * Payload of `board:update` (spec 004/R4, R5): the full board of a phase.
 * The palette, edge ends and unique ids are checked by BoardsService.
 */
export class BoardUpdateDto {
  @IsString({ message: 'must be a string' })
  @idRule()
  phaseId!: string;

  @IsInt({ message: 'must be an integer' })
  @Min(1, { message: 'must be at least 1' })
  version!: number;

  @IsArray({ message: 'must be an array' })
  @ArrayMaxSize(BOARD_LIMITS.nodes, { message: `must have at most ${BOARD_LIMITS.nodes} nodes` })
  @ValidateNested({ each: true })
  @Type(() => BoardNodeDto)
  nodes!: BoardNodeDto[];

  @IsArray({ message: 'must be an array' })
  @ArrayMaxSize(BOARD_LIMITS.edges, { message: `must have at most ${BOARD_LIMITS.edges} edges` })
  @ValidateNested({ each: true })
  @Type(() => BoardEdgeDto)
  edges!: BoardEdgeDto[];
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
