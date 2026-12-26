import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { AppError } from './app-error';
import { asLang, tr } from './lang';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const lang = asLang(request.headers['x-lang'] ?? request.headers['accept-language']);

    const incoming = request.headers['x-request-id'];
    const requestId = typeof incoming === 'string' && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID();

    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = tr(lang, 'Внутренняя ошибка. Попробуйте ещё раз.', 'Internal error. Please try again.');
    let details: unknown;

    if (exception instanceof AppError) {
      statusCode = exception.getStatus();
      message = tr(lang, exception.ru, exception.en);
    } else if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const payload = exception.getResponse();
      if (typeof payload === 'string') message = payload;
      else if (payload && typeof payload === 'object') {
        const body = payload as { message?: unknown; details?: unknown };
        if (Array.isArray(body.message)) message = body.message.join('; ');
        else if (typeof body.message === 'string') message = body.message;
        details = body.details;
      }
      if (statusCode === 429) {
        message = tr(lang, 'Слишком много попыток. Подождите минуту.', 'Too many attempts. Wait a minute.');
      } else if (statusCode === 413) {
        message = tr(lang, 'Файл слишком большой.', 'The file is too large.');
      }
    }
    if (statusCode >= 500 && !(exception instanceof AppError)) {
      const text = exception instanceof Error ? (exception.stack ?? exception.message) : String(exception);
      this.logger.error(`[${requestId}] ${request.method} ${request.path} -> ${text}`);
    }

    if (response.headersSent) return;
    response.setHeader('x-request-id', requestId);
    response.status(statusCode).json({ statusCode, message, ...(details ? { details } : {}), requestId });
  }
}
