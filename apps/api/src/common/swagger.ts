import { HttpStatus } from '@nestjs/common';
import { defaultsByStatus, ErrorBody, FieldError } from './errors.js';

/** Swagger'dagi xato javobi misoli — haqiqiy formatning o'zi. */
export function errorExample(
  status: HttpStatus,
  path: string,
  fields?: FieldError[],
  code?: string,
  message?: string,
  details?: Record<string, unknown>,
): ErrorBody {
  const fallback = defaultsByStatus[status];
  return {
    statusCode: status,
    code: code ?? fallback.code,
    message: message ?? fallback.message,
    ...(fields ? { fields } : {}),
    ...(details ? { details } : {}),
    path,
    requestId: 'b7331800-7835-4ff9-a718-82b3c1718b9c',
    timestamp: '2026-11-28T10:00:00.000Z',
  };
}
