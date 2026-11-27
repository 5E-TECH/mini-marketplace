import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { FieldError, ValidationException } from './errors.js';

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
      return keys.map((key) => ({ field: [...path, key].join('.'), message: "Bunday maydon yo'q" }));
    }
    return [{ field: path.join('.') || '(body)', message: issue.message }];
  });
}

/**
 * `@Body({ schema })`, `@Query({ schema })`, `@Param(..., { schema })` uchun global pipe.
 * Xato bo'lsa 400 `VALIDATION_ERROR` va har bir maydon nomi bilan qaytadi.
 */
export function createValidationPipe() {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues) => new ValidationException(toFieldErrors(issues)),
  });
}
