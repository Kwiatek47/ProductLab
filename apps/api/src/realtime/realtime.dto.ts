import { plainToInstance } from 'class-transformer';
import { IsBoolean, IsInt, IsString, Length, Matches, Max, Min, validate } from 'class-validator';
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
