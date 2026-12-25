import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';

interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  details?: string[];
  requestId: string;
  timestamp: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const incomingId = request.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && incomingId.trim()
        ? incomingId.trim()
        : randomUUID();
    response.setHeader('x-request-id', requestId);

    const isHttp = exception instanceof HttpException;
    const statusCode = isHttp
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    let error = HttpStatus[statusCode] || 'Error';
    let message = 'Internal server error';
    let details: string[] | undefined;

    if (isHttp) {
      const payload = exception.getResponse();
      if (typeof payload === 'string') {
        message = payload;
      } else if (payload && typeof payload === 'object') {
        const obj = payload as Record<string, unknown>;
        if (typeof obj.error === 'string' && obj.error.trim()) {
          error = obj.error;
        }
        if (Array.isArray(obj.message)) {
          details = obj.message.map((m) => String(m));
          message = details.join('; ');
        } else if (typeof obj.message === 'string' && obj.message.trim()) {
          message = obj.message;
        } else if (typeof obj.error === 'string' && obj.error.trim()) {
          message = obj.error;
        } else {
          message = exception.message || error;
        }
      }
    } else {
      const errName = exception instanceof Error ? exception.name : 'UnknownError';
      const errMsg = exception instanceof Error ? exception.message : String(exception);
      this.logger.error(
        `[${requestId}] ${request.method} ${request.url} -> ${errName}: ${errMsg}`,
      );
      if (process.env.NODE_ENV !== 'production' && exception instanceof Error) {
        message = exception.message;
      }
    }

    const body: ErrorBody = {
      statusCode,
      error,
      message,
      ...(details ? { details } : {}),
      requestId,
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(body);
  }
}
