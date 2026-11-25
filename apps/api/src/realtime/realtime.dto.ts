import { plainToInstance, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  validate,
} from 'class-validator';
import { BLOCK_KINDS, BOARD_LIMITS, type BlockKind } from '../sessions/board';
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

/** A recording lasts at most 60 seconds (spec 006/R1). */
export const MAX_RECORDING_MILLISECONDS = 60_000;
/** 60 seconds of compressed speech fit easily. Socket.IO allows a slightly bigger message. */
export const MAX_AUDIO_BYTES = 2_000_000;

/** The fields of `voice:send` besides the audio (spec 006/R1). */
export class VoiceSendDto {
  @IsString({ message: 'must be a string' })
  @Matches(/^audio\/(webm|ogg|mp4|mpeg|wav)(;[ -~]{0,80})?$/, { message: 'must be a supported audio type' })
  mimeType!: string;

  @IsInt({ message: 'must be an integer' })
  @Min(1, { message: 'must be at least 1' })
  @Max(MAX_RECORDING_MILLISECONDS, { message: 'must be at most 60000 (60 seconds)' })
  durationMs!: number;
}

/** A validated `voice:send` payload. */
export interface VoiceRecording {
  audio: Buffer;
  mimeType: string;
  durationMs: number;
}

/** Payload of `voice:output`: the speaker switch (spec 006/R8). */
export class VoiceOutputDto {
  @IsBoolean({ message: 'must be a boolean' })
  enabled!: boolean;
}

/** Payload of `phase:respond`: the answer to a phase change proposal (spec 005/R14). */
export class PhaseRespondDto {
  @IsBoolean({ message: 'must be a boolean' })
  accept!: boolean;
}

/** Payload of `voice:recording`: the user started or ended a recording (spec 006/R5). */
export class VoiceRecordingDto {
  @IsBoolean({ message: 'must be a boolean' })
  active!: boolean;
}

/**
 * Validates `voice:send`. The audio is binary, so it is checked here and not
 * by class-validator. Error messages never contain the audio (spec 006/R6).
 */
export async function validateRecording(payload: unknown): Promise<VoiceRecording> {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new WsError('VALIDATION_FAILED', 'Payload must be an object');
  }
  const { audio, ...fields } = payload as Record<string, unknown>;
  const { mimeType, durationMs } = await validatePayload(VoiceSendDto, fields);
  const bytes = toBuffer(audio);
  if (!bytes) throw new WsError('VALIDATION_FAILED', 'audio must be binary data');
  if (bytes.length === 0 || bytes.length > MAX_AUDIO_BYTES) {
    throw new WsError('VALIDATION_FAILED', `audio must have 1 to ${MAX_AUDIO_BYTES} bytes`);
  }
  return { audio: bytes, mimeType, durationMs };
}

function toBuffer(value: unknown): Buffer | undefined {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  return undefined;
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

/** One block of a UI screen (spec 004/R2). */
export class ScreenBlockDto {
  @IsIn(BLOCK_KINDS, { message: `must be one of: ${BLOCK_KINDS.join(', ')}` })
  kind!: BlockKind;

  @IsString({ message: 'must be a string' })
  @textRule()
  text!: string;
}

/**
 * Fields of a node: `text` for a card, or `title` and `blocks` for a UI
 * screen (spec 004/R2). Which fields a type needs, and the limit of 8 blocks,
 * are checked by `boardProblems`.
 */
export class BoardNodeDataDto {
  @IsOptional()
  @IsString({ message: 'must be a string' })
  @textRule()
  text?: string;

  @IsOptional()
  @IsString({ message: 'must be a string' })
  @textRule()
  title?: string;

  @IsOptional()
  @IsArray({ message: 'must be an array' })
  // A generous shape limit; the limit of spec 004/R5 (8) gives its own message.
  @ArrayMaxSize(100, { message: 'must have at most 100 items' })
  @ValidateNested({ each: true })
  @Type(() => ScreenBlockDto)
  blocks?: ScreenBlockDto[];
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
