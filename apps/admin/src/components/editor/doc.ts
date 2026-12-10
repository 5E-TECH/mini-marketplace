/**
 * Muharrir hujjati (TipTap JSON) — API (BE-13, `apps/api/src/editor/editor.schema.ts`) va sayt (FE-12) bilan umumiy
 * shartnoma: docs/editor.md. Bu fayl React va TipTap'ga bog'liq emas — asosiy bo'lakka tushsa ham yengil.
 */

export interface EditorMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface EditorNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: EditorNode[];
  text?: string;
  marks?: EditorMark[];
}

export interface EditorDoc extends EditorNode {
  type: 'doc';
  content: EditorNode[];
}

/** Maydon qiymati: hujjat yoki (eski yozuv, import) HTML matn; bo'sh — null */
export type EditorContent = EditorDoc | string;

export type EditorLang = 'uz' | 'ru';

export const LANG_LABEL: Record<EditorLang, string> = { uz: 'Oʻzbekcha', ru: 'Русский' };

export const isEditorDoc = (value: unknown): value is EditorDoc =>
  typeof value === 'object' &&
  value !== null &&
  (value as EditorDoc).type === 'doc' &&
  Array.isArray((value as EditorDoc).content);

/** Matnsiz bo'lsa ham ko'rinadigan bloklar (API `editor-doc.ts` bilan bir xil) */
const VISIBLE_ATOMS = new Set(['image', 'gallery', 'video', 'youtube', 'instagram', 'horizontalRule', 'button']);

/**
 * Hujjatda ko'rinadigan narsa bormi: matn, rasm, video, tugma… Bo'sh paragraf va bo'sh jadval hisoblanmaydi —
 * API bunday maydonni `null` qilib saqlaydi, muharrir ham shunda `null` beradi.
 */
export function docHasContent(doc: unknown): boolean {
  if (!doc || typeof doc !== 'object') return false;
  const node = doc as { type?: string; text?: string; content?: unknown[] };
  if (typeof node.text === 'string' && node.text.trim()) return true;
  if (node.type && VISIBLE_ATOMS.has(node.type)) return true;
  return Array.isArray(node.content) && node.content.some(docHasContent);
}

/** Belgilar soni (matn va qator ko'chishi) — muharrir pastidagi hisoblagich bilan bir xil */
export function countCharacters(doc: unknown): number {
  if (!doc || typeof doc !== 'object') return 0;
  const node = doc as EditorNode;
  if (node.type === 'text') return node.text?.length ?? 0;
  if (node.type === 'hardBreak') return 1;
  return (node.content ?? []).reduce((sum, child) => sum + countCharacters(child), 0);
}

/** «1 248» */
export const formatCount = (value: number) => value.toLocaleString('ru-RU').replace(/ /g, ' ');

/** Qisqa matn (shablonlar ro'yxati, umumiy blok sarlavhasi) */
export function plainText(doc: unknown, max = 120): string {
  const parts: string[] = [];
  const walk = (node: EditorNode) => {
    if (typeof node.text === 'string') parts.push(node.text);
    node.content?.forEach(walk);
    if (node.type !== 'text' && node.type !== 'hardBreak') parts.push(' ');
  };
  if (isEditorDoc(doc)) walk(doc);
  const text = parts.join('').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** API chegaralari (editor.schema.ts `EDITOR_LIMITS`) */
export const EDITOR_LIMITS = {
  maxDepth: 40,
  maxNodes: 50_000,
  galleryMin: 2,
  galleryMax: 4,
  maxTextAttr: 500,
  maxButtonText: 80,
} as const;
