/** Matnsiz bo'lsa ham ko'rinadigan bloklar */
const VISIBLE_ATOMS = new Set(['image', 'gallery', 'video', 'youtube', 'instagram', 'horizontalRule', 'button']);

/** Muharrir (TipTap) hujjatida ko'rinadigan narsa bormi: matn, rasm, video, tugma… (bo'sh paragraflar va bo'sh jadval hisobga olinmaydi) */
export function docHasContent(doc: unknown): boolean {
  if (!doc || typeof doc !== 'object') return false;
  const node = doc as { type?: string; text?: string; content?: unknown[] };
  if (typeof node.text === 'string' && node.text.trim()) return true;
  if (node.type && VISIBLE_ATOMS.has(node.type)) return true;
  return Array.isArray(node.content) && node.content.some(docHasContent);
}
