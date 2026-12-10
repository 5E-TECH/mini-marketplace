import type { EditorNode } from './editor.schema.js';

/**
 * Saytdagi muharrir rasmi uchun fayl ma'lumoti — mahsulot galereyasidagi rasm (`siteImage`) bilan bir xil:
 * asl fayl o'lchami (sayt `width/height` beradi — matn sakramaydi) va `<picture>` uchun AVIF/WebP `srcset`.
 */
export interface EditorImageFile {
  width: number | null;
  height: number | null;
  /** Siqish tugaguncha bo'sh — sayt asl faylni ko'rsatadi */
  sources: { type: string; srcset: string }[];
}

/** Rasm manzilidan xotiradagi kalit (`media/2026/12/<uuid>/original.jpg`); boshqa manzil — null */
const keyOf = (src: unknown, mediaBase: string): string | null =>
  typeof src === 'string' && src.startsWith(mediaBase) && src.length > mediaBase.length ? src.slice(mediaBase.length) : null;

/** Hujjatlardagi hamma rasm (galereya, jadval, savol-javob, eslatma ichida ham) fayl kalitlari, takrorsiz */
export function imageKeys(docs: readonly (EditorNode | null | undefined)[], mediaBase: string): string[] {
  const keys = new Set<string>();
  const walk = (node: EditorNode) => {
    if (node.type === 'image') {
      const key = keyOf(node.attrs?.src, mediaBase);
      if (key) keys.add(key);
    }
    node.content?.forEach(walk);
  };
  for (const doc of docs) if (doc) walk(doc);
  return [...keys];
}

/**
 * Rasm tugunlariga fayl ma'lumoti qo'shiladi: `sources` (AVIF/WebP srcset), `naturalWidth`, `naturalHeight`.
 * Asl nusxa o'zgarmaydi (yangi hujjat qaytadi). Bazada topilmagan rasm (variant manzili, eski yozuv) — o'zgarishsiz.
 */
export function withImageFiles<T extends EditorNode | null>(doc: T, mediaBase: string, files: ReadonlyMap<string, EditorImageFile>): T {
  if (!doc || !files.size) return doc;
  const walk = (node: EditorNode): EditorNode => {
    if (node.type === 'image') {
      const key = keyOf(node.attrs?.src, mediaBase);
      const file = key ? files.get(key) : undefined;
      return file ? { ...node, attrs: { ...node.attrs, naturalWidth: file.width, naturalHeight: file.height, sources: file.sources } } : node;
    }
    return node.content ? { ...node, content: node.content.map(walk) } : node;
  };
  return walk(doc) as T;
}
