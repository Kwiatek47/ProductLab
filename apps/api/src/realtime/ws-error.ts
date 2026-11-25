import { BadRequestException, ConflictException, Logger, NotFoundException } from '@nestjs/common';
import { StaleBoardVersionError } from '../sessions/boards.service';

/** Error codes of the WebSocket API (docs/api.md, "Error codes"). */
export type WsErrorCode =
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'INVALID_STATE'
  | 'VOICE_FAILED'
  | 'STALE_BOARD_VERSION'
  | 'INTERNAL_ERROR';

export class WsError extends Error {
  constructor(
    readonly code: WsErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Acknowledgement of every client event (docs/api.md, "WebSocket API"). */
export type Ack<T> = { ok: true; data?: T } | { ok: false; error: { code: WsErrorCode; message: string } };

const logger = new Logger('RealtimeGateway');

/**
 * Runs a client event handler and turns its result or error into an
 * acknowledgement. Domain services throw Nest HTTP exceptions: 404 becomes
 * NOT_FOUND, 409 INVALID_STATE and 400 VALIDATION_FAILED. A stale board
 * version becomes STALE_BOARD_VERSION.
 */
export async function acknowledge<T>(handler: () => Promise<T>): Promise<Ack<T>> {
  try {
    const data = await handler();
    return data === undefined ? { ok: true } : { ok: true, data };
  } catch (error) {
    return { ok: false, error: toWsError(error) };
  }
}

function toWsError(error: unknown): { code: WsErrorCode; message: string } {
  if (error instanceof WsError) return { code: error.code, message: error.message };
  if (error instanceof StaleBoardVersionError) return { code: 'STALE_BOARD_VERSION', message: error.message };
  if (error instanceof NotFoundException) return { code: 'NOT_FOUND', message: error.message };
  if (error instanceof ConflictException) return { code: 'INVALID_STATE', message: error.message };
  if (error instanceof BadRequestException) return { code: 'VALIDATION_FAILED', message: error.message };
  logger.error(error instanceof Error ? error.stack : String(error));
  return { code: 'INTERNAL_ERROR', message: 'Internal server error' };
}
