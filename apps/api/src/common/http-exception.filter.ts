import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../generated/prisma/client.js';
import { AppException, defaultsByStatus, ErrorBody, ErrorCode } from './errors.js';
import { NUL_TEXT_MESSAGE } from './nul-byte.js';
import { requestIdOf } from './request-id.js';

const INVALID_JSON = 'Soʻrov tanasi toʻgʻri JSON emas';
const isJsonParseError = (error: unknown) => (error as { type?: string } | null)?.type === 'entity.parse.failed';

interface DatabaseRejection {
  status: HttpStatus;
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

/**
 * Bazadagi qoida rad etgan so'rov (servis oldindan tekshirmagan holat) — 500 emas, tushunarli 4xx.
 * Asosiy tekshiruvlar servislarda; bu — xavfsizlik to'ri.
 */
function databaseRejection(exception: Prisma.PrismaClientKnownRequestError): DatabaseRejection | undefined {
  const cause = (exception.meta as { driverAdapterError?: { cause?: { originalCode?: string; constraint?: unknown } } } | undefined)?.driverAdapterError?.cause;
  const constraint = /constraint "([^"]+)"/.exec(exception.message)?.[1];
  switch (exception.code) {
    case 'P2002':
      return { status: HttpStatus.CONFLICT, code: ErrorCode.Conflict, message: 'Bunday qiymat allaqachon bor' };
    case 'P2003':
      return { status: HttpStatus.CONFLICT, code: ErrorCode.Conflict, message: 'Bogʻliq maʼlumot bor yoki topilmadi' };
    case 'P2025':
      return { status: HttpStatus.NOT_FOUND, code: ErrorCode.NotFound, message: 'Topilmadi' };
    case 'P2000':
      return { status: HttpStatus.BAD_REQUEST, code: ErrorCode.Validation, message: 'Qiymat juda uzun' };
  }
  // Matnda NUL (22021 — matn ustuni, 22P05 — JSONB): kirishda to'xtatilmagan yo'l (`nul-byte.ts`) — 500 emas
  if (cause?.originalCode === '22021' || cause?.originalCode === '22P05') {
    return { status: HttpStatus.BAD_REQUEST, code: ErrorCode.Validation, message: NUL_TEXT_MESSAGE };
  }
  if (cause?.originalCode === '23514') {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: 'CONSTRAINT_VIOLATION',
      message: 'Maʼlumot qoidaga zid',
      ...(constraint ? { details: { constraint } } : {}),
    };
  }
  return undefined;
}

/**
 * Har qanday xatoni bitta formatga keltiradi: `{ statusCode, code, message, fields?, path, requestId, timestamp }`.
 * Kutilmagan xatolar logga to'liq yoziladi, mijozga esa faqat umumiy xabar boradi (stack trace chiqmaydi).
 *
 * O'z xabari bilan xato qaytarish uchun `AppException` ishlating. Nest'ning tayyor istisnolari
 * (`NotFoundException` va h.k.) status bo'yicha standart o'zbekcha xabar bilan qaytadi —
 * shunda Nest/Express'ning inglizcha matnlari («Cannot GET /x») mijozga chiqmaydi.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException');

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const body = this.toBody(exception, req);

    if (body.statusCode >= 500) {
      const err = exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(`${req.method} ${req.originalUrl} → ${body.statusCode} [${body.requestId}] ${err.message}`, err.stack);
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      // Servis tekshirmagan holat — ko'rinib tursin
      const constraint = typeof body.details?.constraint === 'string' ? body.details.constraint : '';
      this.logger.warn(`${req.method} ${req.originalUrl} → ${body.statusCode} [${body.requestId}] baza rad etdi: ${exception.code} ${constraint}`);
    }

    if (res.headersSent) return;
    const retryAfter = body.details?.retryAfterSeconds;
    if (typeof retryAfter === 'number') res.setHeader('Retry-After', String(Math.ceil(retryAfter)));
    res.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown, req: Request): ErrorBody {
    const base = {
      path: req.originalUrl ?? req.url,
      requestId: requestIdOf(req),
      timestamp: new Date().toISOString(),
    };

    if (exception instanceof AppException) {
      return {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: exception.message,
        ...(exception.fields?.length ? { fields: exception.fields } : {}),
        ...(exception.details ? { details: exception.details } : {}),
        ...base,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const rejection = databaseRejection(exception);
      if (rejection) {
        return {
          statusCode: rejection.status,
          code: rejection.code,
          message: rejection.message,
          ...(rejection.details ? { details: rejection.details } : {}),
          ...base,
        };
      }
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const fallback = defaultsByStatus[status] ?? defaultsByStatus[status >= 500 ? 500 : 400];
      // Nest body-parser xatosini BadRequestException'ga o'raydi, asl xato `cause` da
      const message = isJsonParseError(exception.cause) ? INVALID_JSON : fallback.message;
      return { statusCode: status, code: fallback.code, message, ...base };
    }

    // O'ralmagan Express/body-parser xatolari — status maydoni bor
    const status = (exception as { status?: unknown; statusCode?: unknown } | null)?.status ?? (exception as { statusCode?: unknown } | null)?.statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      const fallback = defaultsByStatus[status] ?? defaultsByStatus[400];
      return {
        statusCode: status,
        code: fallback.code,
        message: isJsonParseError(exception) ? INVALID_JSON : fallback.message,
        ...base,
      };
    }

    const internal = defaultsByStatus[HttpStatus.INTERNAL_SERVER_ERROR];
    return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, code: internal.code, message: internal.message, ...base };
  }
}
