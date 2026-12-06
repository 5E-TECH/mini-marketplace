import { z } from 'zod';
import { EDITOR_LIMITS } from './editor.schema.js';

/**
 * Muharrir maydoni: TipTap hujjati yoki HTML matn. Tarkibi bu yerda emas, servisda tozalanadi
 * (`EditorService.clean`): media manzili va umumiy bloklar uchun sozlama/baza kerak.
 */
export const editorContent = z.union(
  [z.looseObject({ type: z.literal('doc') }), z.string().max(EDITOR_LIMITS.maxHtmlLength, `HTML ko'pi bilan ${EDITOR_LIMITS.maxHtmlLength.toLocaleString('ru-RU')} belgi`)],
  { error: 'Muharrir hujjati ({ type: "doc", content: [...] }) yoki HTML matn kutilgan' },
);
