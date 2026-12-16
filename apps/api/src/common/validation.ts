import { type ArgumentMetadata, StandardSchemaValidationPipe } from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { FieldError, ValidationException } from './errors.js';
import { nulFieldErrors, nulFields } from './nul-byte.js';

const keyOf = (segment: PropertyKey | StandardSchemaV1.PathSegment) =>
  typeof segment === 'object' ? segment.key : segment;

const pathOf = (path: readonly (PropertyKey | StandardSchemaV1.PathSegment)[] | undefined) =>
  (path ?? []).map((segment) => String(keyOf(segment)));

export function toFieldErrors(issues: readonly StandardSchemaV1.Issue[]): FieldError[] {
  return issues.flatMap((issue) => {
    const path = pathOf(issue.path);
    // Zod ortiqcha kalitlarni bitta xato sifatida beradi — har birini o'z maydoni bilan ko'rsatamiz
    const keys = (issue as { code?: string; keys?: string[] }).code === 'unrecognized_keys' ? (issue as { keys?: string[] }).keys : undefined;
    if (keys?.length) {
      return keys.map((key) => ({ field: [...path, key].join('.'), message: 'Bunday maydon yoʻq' }));
    }
    return [{ field: path.join('.') || '(body)', message: issue.message }];
  });
}

/** Nomli argument (`@Param('token', { schema })`) xatosi o'z nomi bilan: `(body)` emas, `token` */
export function withArgumentName(fields: readonly FieldError[], name: string | undefined): FieldError[] {
  if (!name) return [...fields];
  return fields.map((error) => ({ ...error, field: error.field === '(body)' ? name : `${name}.${error.field}` }));
}

class FieldValidationPipe extends StandardSchemaValidationPipe {
  override async transform<T>(value: T, metadata: ArgumentMetadata): Promise<T> {
    let result: T;
    try {
      result = await super.transform(value, metadata);
    } catch (error) {
      if (error instanceof ValidationException && metadata.data) throw new ValidationException(withArgumentName(error.fields ?? [], metadata.data));
      throw error;
    }
    // Sxemadan o'tgan body'da NUL qolsa (bazaga yetsa 500 bo'lardi) — 400 maydon nomi bilan. Sxemaning o'zi
    // tozalaydigan maydonlar (buyurtma izohi, UTM) va muharrir hujjati avvalgidek o'tadi. Manzil — `rejectNulInUrl`
    if (metadata.type === 'body') {
      const fields = nulFields(result);
      if (fields.length) throw new ValidationException(withArgumentName(nulFieldErrors(fields), metadata.data));
    }
    return result;
  }
}

/**
 * `@Body({ schema })`, `@Query({ schema })`, `@Param(..., { schema })` uchun global pipe.
 * Xato bo'lsa 400 `VALIDATION_ERROR` va har bir maydon nomi bilan qaytadi. Body (sxemasizi ham) NUL belgisiz
 * bo'lishi kerak (`nul-byte.ts`).
 */
export function createValidationPipe() {
  return new FieldValidationPipe({
    exceptionFactory: (issues) => new ValidationException(toFieldErrors(issues)),
  });
}
