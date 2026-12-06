import { EDITOR_LIMITS, EditorContentError, RemovedLog } from './editor.schema.js';
import { htmlToDoc } from './html-to-doc.js';
import { sanitizeDoc, type SanitizeOptions, type SanitizeResult } from './sanitize-doc.js';

/**
 * Muharrir maydoniga kelgan qiymat: TipTap hujjati (JSON) yoki HTML matn.
 * HTML avval hujjatga aylantiriladi, keyin ikkalasi bir xil qoidalar bilan tozalanadi.
 */
export function sanitizeContent(input: unknown, options: SanitizeOptions): SanitizeResult {
  const log = new RemovedLog();
  if (typeof input === 'string') {
    if (input.length > EDITOR_LIMITS.maxHtmlLength) {
      throw new EditorContentError(`HTML juda katta: ko'pi bilan ${EDITOR_LIMITS.maxHtmlLength.toLocaleString('ru-RU')} belgi`);
    }
    return sanitizeDoc(htmlToDoc(input, log), options, log);
  }
  return sanitizeDoc(input, options, log);
}
