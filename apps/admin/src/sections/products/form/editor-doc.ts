import type { EditorContent, EditorDoc, EditorNode } from '@/api/products';

/**
 * Muharrir hujjati (TipTap JSON, docs/editor.md) ↔ oddiy matn. ADM-06 dagi kengaytirilgan muharrir kelguncha
 * `DescriptionField` shu bilan ishlaydi: xatboshilar bo'sh qator bilan, xatboshi ichidagi yangi qator — `hardBreak`.
 */

const isNode = (value: unknown): value is EditorNode =>
  typeof value === 'object' && value !== null && typeof (value as EditorNode).type === 'string';

export const isEditorDoc = (value: unknown): value is EditorDoc => isNode(value) && value.type === 'doc';

/** Xatboshi tekislanishi oddiy matnda yo'qolmaydigan holat (chap yoki berilmagan) */
const plainAlign = (attrs: Record<string, unknown> | undefined) =>
  !attrs || attrs.textAlign === undefined || attrs.textAlign === null || attrs.textAlign === 'left';

/**
 * Hujjat faqat oddiy xatboshilardan iboratmi (belgisiz matn va qator ko'chirish). Shunday bo'lsa — oddiy maydonda
 * tahrirlash hech narsani yo'qotmaydi; aks holda (sarlavha, ro'yxat, qalin matn, rasm…) formatlash yo'qoladi.
 */
export function isPlainDoc(content: EditorContent | null | undefined): boolean {
  if (content === null || content === undefined) return true;
  if (typeof content === 'string') return false;
  return (content.content ?? []).every(
    (block) =>
      block.type === 'paragraph' &&
      plainAlign(block.attrs) &&
      (block.content ?? []).every(
        (inline) => (inline.type === 'text' && !inline.marks?.length) || inline.type === 'hardBreak',
      ),
  );
}

/** HTML matndan ko'rinadigan matn (eski yozuv yoki qo'yilgan HTML) — faqat ko'rsatish uchun */
function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const element of doc.querySelectorAll('br')) element.replaceWith('\n');
  for (const element of doc.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote, tr')) {
    element.append('\n\n');
  }
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

function inlineText(node: EditorNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  return (node.content ?? []).map(inlineText).join('');
}

/** Blok tugunlari ichidagi matn: har blok alohida xatboshi (ro'yxat bandlari, jadval kataklari ham) */
function blockTexts(node: EditorNode): string[] {
  if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'detailsSummary') {
    return [inlineText(node)];
  }
  if (node.type === 'image') {
    const caption = node.attrs?.caption ?? node.attrs?.alt;
    return typeof caption === 'string' && caption.trim() ? [caption] : [];
  }
  if (node.type === 'button') {
    const text = node.attrs?.text;
    return typeof text === 'string' && text.trim() ? [text] : [];
  }
  return (node.content ?? []).flatMap(blockTexts);
}

/** Hujjatdagi matn (xatboshilar orasida bo'sh qator) */
export function docToPlainText(content: EditorContent | null | undefined): string {
  if (content === null || content === undefined) return '';
  if (typeof content === 'string') return htmlToText(content);
  return blockTexts(content)
    .map((text) => text.replace(/\s+$/g, ''))
    .filter((text, index, list) => text !== '' || (index > 0 && list[index - 1] !== ''))
    .join('\n\n')
    .trim();
}

/** Oddiy matn → hujjat. Bo'sh matn — `null` (server ham bo'sh hujjatni `null` qiladi) */
export function plainTextToDoc(text: string): EditorDoc | null {
  const paragraphs = text
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .map((paragraph) => paragraph.replace(/^\n+|\n+$/g, ''))
    .filter((paragraph) => paragraph.trim() !== '');
  if (!paragraphs.length) return null;
  return {
    type: 'doc',
    content: paragraphs.map((paragraph) => {
      const lines = paragraph.split('\n');
      const inline: EditorNode[] = [];
      lines.forEach((line, index) => {
        if (index > 0) inline.push({ type: 'hardBreak' });
        if (line) inline.push({ type: 'text', text: line });
      });
      return { type: 'paragraph', content: inline };
    }),
  };
}

/** Ko'rinadigan matn bormi (bo'sh hujjat, faqat bo'sh xatboshilar — yo'q) */
export function hasDocContent(content: EditorContent | null | undefined): boolean {
  if (content === null || content === undefined) return false;
  if (typeof content === 'string') return htmlToText(content) !== '';
  const visible = (node: EditorNode): boolean =>
    (node.type === 'text' && Boolean(node.text?.trim())) ||
    ['image', 'gallery', 'youtube', 'instagram', 'video', 'button', 'table', 'horizontalRule', 'sharedBlock'].includes(
      node.type,
    ) ||
    (node.content ?? []).some(visible);
  return (content.content ?? []).some(visible);
}
