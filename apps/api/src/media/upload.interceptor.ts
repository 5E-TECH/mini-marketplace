import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import multer from 'multer';
import type { Observable } from 'rxjs';
import { AppException, ErrorCode } from '../common/errors.js';
import { MAX_FILES_PER_UPLOAD, SIZE_LIMITS } from './media.constants.js';
import { MediaErrorCode } from './media.service.js';

/** Yuklanayotgan fayllar avval vaqtinchalik papkaga (xotiraga emas) — 10 ta katta video ham serverni bo'g'maydi */
export const UPLOAD_TMP_DIR = join(tmpdir(), 'nafis-uploads');

function toHttpError(error: unknown): AppException {
  const code = (error as { code?: string }).code;
  const field = (error as { field?: string }).field;
  if (code === 'LIMIT_FILE_SIZE') {
    return new AppException(HttpStatus.PAYLOAD_TOO_LARGE, MediaErrorCode.TooLarge, "Fayl juda katta: video ko'pi bilan 50 MB, rasm — 15 MB", [
      { field: 'files', message: "Fayl juda katta" },
    ]);
  }
  if (code === 'LIMIT_FILE_COUNT' || (code === 'LIMIT_UNEXPECTED_FILE' && field === 'files')) {
    return new AppException(HttpStatus.BAD_REQUEST, MediaErrorCode.TooManyFiles, `Bir martada ko'pi bilan ${MAX_FILES_PER_UPLOAD} ta fayl yuklash mumkin`, [
      { field: 'files', message: `Ko'pi bilan ${MAX_FILES_PER_UPLOAD} ta fayl` },
    ]);
  }
  if (code === 'LIMIT_UNEXPECTED_FILE') {
    return new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", [
      { field: field ?? 'files', message: 'Fayllar «files» maydonida yuborilishi kerak' },
    ]);
  }
  return new AppException(HttpStatus.BAD_REQUEST, ErrorCode.BadRequest, "So'rov noto'g'ri: fayllar multipart/form-data bilan «files» maydonida yuborilishi kerak");
}

/** `files` maydonidagi 1–10 ta fayl (multipart/form-data). Xatolar — o'zbekcha va maydon nomi bilan */
@Injectable()
export class MediaUploadInterceptor implements NestInterceptor {
  private readonly handler = multer({
    storage: multer.diskStorage({ destination: UPLOAD_TMP_DIR, filename: (_req, _file, done) => done(null, randomUUID()) }),
    limits: { fileSize: SIZE_LIMITS.video, files: MAX_FILES_PER_UPLOAD, fields: 10, parts: MAX_FILES_PER_UPLOAD + 10 },
    // Kirill va o'zbekcha fayl nomlari buzilmasin
    defParamCharset: 'utf8',
  }).array('files', MAX_FILES_PER_UPLOAD);

  constructor() {
    mkdirSync(UPLOAD_TMP_DIR, { recursive: true });
  }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    await new Promise<void>((resolve, reject) => {
      this.handler(req, res, (error: unknown) => (error ? reject(toHttpError(error)) : resolve()));
    });
    return next.handle();
  }
}
