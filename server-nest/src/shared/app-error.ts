import { HttpException, HttpStatus } from '@nestjs/common';

/** An error meant for the person using the app, in both interface languages. */
export class AppError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly ru: string,
    readonly en: string,
  ) {
    super({ message: en }, status);
  }
}

export const badRequest = (ru: string, en: string) => new AppError(HttpStatus.BAD_REQUEST, ru, en);
export const notFound = (ru = 'Запись не найдена', en = 'Record not found') => new AppError(HttpStatus.NOT_FOUND, ru, en);
export const conflict = (ru: string, en: string) => new AppError(HttpStatus.CONFLICT, ru, en);
export const forbidden = (ru = 'Недостаточно прав', en = 'Not allowed') => new AppError(HttpStatus.FORBIDDEN, ru, en);
export const unauthorized = (ru: string, en: string) => new AppError(HttpStatus.UNAUTHORIZED, ru, en);
export const unavailable = (ru: string, en: string) => new AppError(HttpStatus.SERVICE_UNAVAILABLE, ru, en);

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : typeof error === 'string' ? error : 'unknown error';
