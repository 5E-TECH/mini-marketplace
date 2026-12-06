/** Muharrir (TipTap) hujjatida ko'rinadigan narsa bormi: matn, rasm, jadval… (bo'sh paragraflar hisobga olinmaydi) */
export function docHasContent(doc: unknown): boolean {
  if (!doc || typeof doc !== 'object') return false;
  const node = doc as { type?: string; text?: string; content?: unknown[] };
  if (typeof node.text === 'string' && node.text.trim()) return true;
  if (node.type && ['image', 'video', 'youtube', 'horizontalRule'].includes(node.type)) return true;
  return Array.isArray(node.content) && node.content.some(docHasContent);
}
