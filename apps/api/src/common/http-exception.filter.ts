import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { STATUS_CODES, ServerResponse } from 'node:http';

export interface FieldError {
  field: string;
  message: string;
}

/** The one error format of the REST API. Contract: docs/api.md, "Common rules". */
export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  details?: FieldError[];
  /** 409 on POST /api/sessions: the id of the user's active session (spec 003/R5). */
  activeSessionId?: string;
}

/** Turns every exception of a REST request into the common error format. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    const body = this.toBody(exception);
    response.statusCode = body.statusCode;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(JSON.stringify(body));
  }

  private toBody(exception: unknown): ErrorBody {
    if (!(exception instanceof HttpException)) {
      // Log only the error, never the request body: it may hold a password.
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
      return errorBody(HttpStatus.INTERNAL_SERVER_ERROR, 'Internal server error');
    }
    const statusCode = exception.getStatus();
    const response = exception.getResponse();
    const message =
      typeof response === 'string' ? response : messageOf(response) ?? exception.message;
    const details = typeof response === 'object' ? detailsOf(response) : undefined;
    const activeSessionId = typeof response === 'object' ? activeSessionIdOf(response) : undefined;
    return {
      ...errorBody(statusCode, message),
      ...(details ? { details } : {}),
      ...(activeSessionId ? { activeSessionId } : {}),
    };
  }
}

export function errorBody(statusCode: number, message: string): ErrorBody {
  return { statusCode, error: STATUS_CODES[statusCode] ?? 'Error', message };
}

function messageOf(response: object): string | undefined {
  const message = (response as { message?: unknown }).message;
  if (typeof message === 'string') return message;
  if (Array.isArray(message)) return message.map(String).join('; ');
  return undefined;
}

function detailsOf(response: object): FieldError[] | undefined {
  const details = (response as { details?: unknown }).details;
  return Array.isArray(details) ? (details as FieldError[]) : undefined;
}

function activeSessionIdOf(response: object): string | undefined {
  const id = (response as { activeSessionId?: unknown }).activeSessionId;
  return typeof id === 'string' ? id : undefined;
}
