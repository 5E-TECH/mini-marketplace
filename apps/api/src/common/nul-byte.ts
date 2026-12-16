import type { NextFunction, Request, Response } from 'express';
import { type FieldError, ValidationException } from './errors.js';

/**
 * NUL belgisi (U+0000, manzilda `%00`). PostgreSQL uni matnda ham (22021 «invalid byte sequence for encoding UTF8:
 * 0x00»), JSONB da ham (22P05) qabul qilmaydi — so'rov bazaga yetsa 500 bo'lardi. Shuning uchun u kirishning o'zida
 * to'xtatiladi: manzil — `rejectNulInUrl`, JSON body — global validatsiya pipe'i (`nulFields`), qolgani (masalan,
 * qo'lda o'qilgan so'rov) — xato filtridagi xavfsizlik to'ri (22021/22P05 → 400).
 */
export const NUL = '\u0000';

/** Maydon xabari (body va so'rov satri) */
export const NUL_TEXT_MESSAGE = 'Matnda koʻrinmas notoʻgʻri belgi (NUL) bor — uni oʻchirib, qayta kiriting';
/** Yo'ldagi `%00` (`/catalog/products/abc%00`) */
export const NUL_PATH_MESSAGE = 'Manzilda notoʻgʻri belgi (%00) bor';
/** Yo'ldagi xato maydoni — body'dagi `(body)` kabi: qaysi parametrligi manzilni o'qishdan oldin noma'lum */
export const PATH_FIELD = '(path)';

/** Javobga ko'pi bilan shuncha maydon yoziladi (minglab NUL'li body javobni shishirmasin) */
const MAX_FIELDS = 20;

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/**
 * Muharrir hujjati (`{ type: 'doc', … }`): uni `EditorService` o'zi tozalaydi — boshqaruv belgilari, NUL ham,
 * olib tashlanadi (`cleanText`, mahsulot tavsifi, statik sahifa, shablon, qoralama). Avvalgidek xatosiz qoladi.
 */
const isEditorDoc = (value: Record<string, unknown>) => value.type === 'doc';

/**
 * Qiymatdagi NUL'li satrlar (va kalitlar) yo'li: `['customerName']`, `['attributes.1.valueUz']`, `['data.nameUz']`.
 * Ildizdagi satr — `(body)`. Sana, Buffer kabi oddiy bo'lmagan obyektlar ichiga kirilmaydi. Chuqur ichma-ich JSON ham
 * stekni to'ldirmaydi (rekursiyasiz).
 */
export function nulFields(value: unknown): string[] {
  const found: string[] = [];
  // Yo'l faqat topilganda yig'iladi (ota tugunlar orqali) — har darajada nusxa olinmaydi
  const pathOf = (node: PathNode | null): string => {
    const keys: string[] = [];
    for (let at = node; at; at = at.parent) keys.push(at.key);
    return keys.reverse().join('.') || '(body)';
  };
  const stack: { value: unknown; node: PathNode | null }[] = [{ value, node: null }];
  while (stack.length && found.length < MAX_FIELDS) {
    const { value: item, node } = stack.pop()!;
    if (typeof item === 'string') {
      if (item.includes(NUL)) found.push(pathOf(node));
    } else if (Array.isArray(item)) {
      for (let index = item.length - 1; index >= 0; index--) stack.push({ value: item[index], node: { parent: node, key: String(index) } });
    } else if (isPlainObject(item) && !isEditorDoc(item)) {
      for (const key of Object.keys(item).reverse()) {
        // Kalitning o'zida NUL — shu maydon xato (tartib saqlansin: navbatga NUL'li satr sifatida)
        stack.push({ value: key.includes(NUL) ? NUL : item[key], node: { parent: node, key: key.replaceAll(NUL, '') } });
      }
    }
  }
  return found;
}

interface PathNode {
  parent: PathNode | null;
  key: string;
}

export const nulFieldErrors = (fields: readonly string[]): FieldError[] =>
  [...new Set(fields)].map((field) => ({ field, message: NUL_TEXT_MESSAGE }));

/**
 * Manzilda (yo'l yoki so'rov satri) `%00` bo'lsa — 400 `VALIDATION_ERROR`, marshrutga yetmasdan: bazaga so'rov ham,
 * ERROR log ham yo'q. Hamma yo'l uchun bitta qoida — slug (`/catalog/categories/abc%00`), id, qidiruv
 * (`?q=abc%00`) va so'rov satrini o'qimaydigan yo'llar ham. Sayt bunday javobni «sahifa yo'q» deb ko'rsatadi (404).
 *
 * Xom NUL manzilga tusha olmaydi (Node HTTP tahlilchisi rad etadi); ochilganda NUL beradigan yagona ko'rinish —
 * `%00` (`%2500` esa oddiy «%00» matni). Xato Nest filtri orqali umumiy formatda qaytadi (`next(error)`).
 */
export function rejectNulInUrl(req: Request, _res: Response, next: NextFunction) {
  const url = req.originalUrl ?? req.url;
  if (!url.includes('%00')) {
    next();
    return;
  }
  const queryAt = url.indexOf('?');
  const fields: FieldError[] = [];
  if ((queryAt < 0 ? url : url.slice(0, queryAt)).includes('%00')) fields.push({ field: PATH_FIELD, message: NUL_PATH_MESSAGE });
  if (queryAt >= 0 && url.includes('%00', queryAt)) {
    // Maydon nomi — kalit (`?q=abc%00` → `q`), Express so'rov satrini xuddi shunday ochadi
    const names: string[] = [];
    for (const [key, value] of new URLSearchParams(url.slice(queryAt + 1))) {
      if (key.includes(NUL) || value.includes(NUL)) names.push(key.replaceAll(NUL, '') || '(query)');
    }
    fields.push(...nulFieldErrors(names.length ? names : ['(query)']));
  }
  next(new ValidationException(fields.slice(0, MAX_FIELDS)));
}
