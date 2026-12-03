import { HttpException, HttpStatus } from '@nestjs/common';

/** Barcha xato javoblari shu formatda qaytadi. */
export interface ErrorBody {
  statusCode: number;
  /** Frontend shu kod bo'yicha o'z tilida xabar chiqaradi. */
  code: string;
  message: string;
  /** Faqat ma'lumot tekshiruvi xatolarida: qaysi maydon va nima noto'g'ri. */
  fields?: FieldError[];
  /** Qo'shimcha ma'lumot, masalan `{ retryAfterSeconds: 32 }` yoki `{ remainingAttempts: 4 }` */
  details?: Record<string, unknown>;
  path: string;
  requestId: string;
  timestamp: string;
}

export interface FieldError {
  field: string;
  message: string;
}

export const ErrorCode = {
  BadRequest: 'BAD_REQUEST',
  Validation: 'VALIDATION_ERROR',
  Unauthorized: 'UNAUTHORIZED',
  Forbidden: 'FORBIDDEN',
  NotFound: 'NOT_FOUND',
  MethodNotAllowed: 'METHOD_NOT_ALLOWED',
  Conflict: 'CONFLICT',
  PayloadTooLarge: 'PAYLOAD_TOO_LARGE',
  UnsupportedMediaType: 'UNSUPPORTED_MEDIA_TYPE',
  TooManyRequests: 'TOO_MANY_REQUESTS',
  Internal: 'INTERNAL_ERROR',
  ServiceUnavailable: 'SERVICE_UNAVAILABLE',
} as const;

// `string & {}` — biznes xatolari o'z kodini qo'sha oladi, tayyor kodlar esa avtomatik taklif qilinadi
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode] | (string & {});

/** Status kodi bo'yicha standart kod va o'zbekcha xabar. */
export const defaultsByStatus: Record<number, { code: ErrorCode; message: string }> = {
  [HttpStatus.BAD_REQUEST]: { code: ErrorCode.BadRequest, message: "So'rov noto'g'ri" },
  [HttpStatus.UNAUTHORIZED]: { code: ErrorCode.Unauthorized, message: 'Avval tizimga kiring' },
  [HttpStatus.FORBIDDEN]: { code: ErrorCode.Forbidden, message: "Bu amal uchun ruxsat yo'q" },
  [HttpStatus.NOT_FOUND]: { code: ErrorCode.NotFound, message: 'Topilmadi' },
  [HttpStatus.METHOD_NOT_ALLOWED]: { code: ErrorCode.MethodNotAllowed, message: "Bu usul qo'llab-quvvatlanmaydi" },
  [HttpStatus.CONFLICT]: { code: ErrorCode.Conflict, message: "Ma'lumot boshqa yozuv bilan to'qnashdi" },
  [HttpStatus.PAYLOAD_TOO_LARGE]: { code: ErrorCode.PayloadTooLarge, message: "Yuborilgan ma'lumot juda katta" },
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: { code: ErrorCode.UnsupportedMediaType, message: 'Bu fayl turi qabul qilinmaydi' },
  [HttpStatus.TOO_MANY_REQUESTS]: { code: ErrorCode.TooManyRequests, message: "So'rovlar juda ko'p, birozdan keyin urinib ko'ring" },
  [HttpStatus.INTERNAL_SERVER_ERROR]: { code: ErrorCode.Internal, message: "Kutilmagan xato yuz berdi. Birozdan keyin qayta urinib ko'ring" },
  [HttpStatus.SERVICE_UNAVAILABLE]: { code: ErrorCode.ServiceUnavailable, message: 'Xizmat vaqtincha ishlamayapti' },
};

/**
 * Biznes xatolari uchun: o'z kodi va xabari bilan.
 *
 * @example throw new AppException(HttpStatus.CONFLICT, 'SLUG_TAKEN', 'Bu havola band')
 */
export class AppException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: FieldError[],
    readonly details?: Record<string, unknown>,
  ) {
    super({ code, message, fields, details }, status);
  }
}

export class ValidationException extends AppException {
  constructor(fields: FieldError[]) {
    super(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", fields);
  }
}
