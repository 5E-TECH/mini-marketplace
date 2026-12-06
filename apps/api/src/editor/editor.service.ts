import { Injectable } from '@nestjs/common';
import { ValidationException } from '../common/errors.js';
import { StorageService } from '../storage/storage.service.js';
import { type EditorDoc, EditorContentError } from './editor.schema.js';
import { sanitizeContent } from './sanitize-content.js';
import { sanitizeDoc, type SanitizeResult } from './sanitize-doc.js';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Muharrir matnini tozalash (XSS himoyasi) — saqlashdan oldin va saytga berishdan oldin.
 * Qoidalar: src/editor/sanitize-doc.ts, shartnoma: docs/editor.md.
 */
@Injectable()
export class EditorService {
  /** O'z xotiramizning ochiq manzili: faqat shu yerdagi rasm va video o'tadi */
  private readonly mediaBase: string;

  constructor(storage: StorageService) {
    this.mediaBase = storage.publicUrl('');
  }

  /**
   * Saqlashdan oldin: hujjat yoki HTML → toza hujjat (ko'rinadigan narsa bo'lmasa — null).
   * Hujjat umuman yaroqsiz (juda chuqur, juda katta) — 400, maydon nomi bilan. `undefined` — tegilmaydi.
   */
  clean(input: unknown, field: string, options: { sharedBlocks?: boolean } = {}): EditorDoc | null | undefined {
    if (input === undefined) return undefined;
    if (input === null) return null;
    return this.run(field, () => sanitizeContent(input, { mediaBase: this.mediaBase, sharedBlocks: options.sharedBlocks }).doc);
  }

  /** Body'dagi muharrir maydonlari tozalangan nusxa (berilmagan maydon — berilmagan bo'lib qoladi) */
  cleanFields<T extends object>(body: T, fields: readonly string[], options: { sharedBlocks?: boolean; prefix?: string } = {}): T {
    const out = { ...body } as Record<string, unknown>;
    for (const field of fields) {
      if (out[field] !== undefined) out[field] = this.clean(out[field], `${options.prefix ?? ''}${field}`, options);
    }
    return out as T;
  }

  /**
   * Avtosaqlangan forma: ichidagi muharrir maydonlari tozalanadi, qolgani (nom, narx…) o'zgarmaydi.
   * Qoralama saytga chiqmaydi, lekin admin panelda qayta ochiladi — shuning uchun u ham tozalanadi.
   */
  cleanDraft(data: Record<string, unknown>, fields: readonly string[], options: { sharedBlocks?: boolean } = {}): Record<string, unknown> {
    const editable = fields.filter((field) => typeof data[field] === 'string' || (isObject(data[field]) && data[field].type === 'doc'));
    return this.cleanFields(data, editable, { ...options, prefix: 'data.' });
  }

  /** Admin panel uchun: toza hujjat va nima olib tashlangani (saqlamaydi) */
  preview(input: unknown, options: { sharedBlocks?: boolean } = {}): SanitizeResult {
    return this.run('content', () => sanitizeContent(input, { mediaBase: this.mediaBase, sharedBlocks: options.sharedBlocks }));
  }

  /**
   * Saytga berishdan oldin: bazadagi matn qayta tekshiriladi (eski yozuvlar, qo'lda kiritilgan ma'lumot),
   * media manzili joriy ochiq manzilga o'giriladi, umumiy blok — oddiy matn. Xato bermaydi: yaroqsiz — null.
   */
  forSite(doc: unknown): EditorDoc | null {
    if (doc === null || doc === undefined) return null;
    try {
      return sanitizeDoc(doc, { mediaBase: this.mediaBase, anyMediaHost: true }).doc;
    } catch {
      return null;
    }
  }

  private run<T>(field: string, work: () => T): T {
    try {
      return work();
    } catch (error) {
      if (error instanceof EditorContentError) throw new ValidationException([{ field, message: error.message }]);
      throw error;
    }
  }
}
