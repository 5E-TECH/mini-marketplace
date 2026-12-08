import type { EditorDoc, EditorNode } from '@/api/settings';

/**
 * Muharrir hujjati (TipTap JSON, docs/editor.md) ↔ oddiy matn — ADM-06 muharriri kelguncha `RichTextField` shu bilan
 * ishlaydi: xatboshilar orasida bo'sh qator, xatboshi ichidagi yangi qator — `hardBreak`.
 */

/** Tekislash oddiy matnda yo'qolmaydi: chap yoki berilmagan */
const plainAlign = (attrs: Record<string, unknown> | undefined) =>
  !attrs || attrs.textAlign === undefined || attrs.textAlign === null || attrs.textAlign === 'left';

/**
 * Hujjat faqat oddiy xatboshilardan iboratmi (belgisiz matn va qator ko'chirish). Shunday bo'lsa, oddiy maydonda
 * tahrirlash hech narsani yo'qotmaydi; aks holda (qalin matn, ro'yxat, eslatma…) formatlash yo'qoladi.
 */
export function isPlainDoc(doc: EditorDoc | null | undefined): boolean {
  if (!doc) return true;
  return (doc.content ?? []).every(
    (block) =>
      block.type === 'paragraph' &&
      plainAlign(block.attrs) &&
      (block.content ?? []).every(
        (inline) => (inline.type === 'text' && !inline.marks?.length) || inline.type === 'hardBreak',
      ),
  );
}

function inlineText(node: EditorNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  return (node.content ?? []).map(inlineText).join('');
}

/** Har blok alohida xatboshi (ro'yxat bandlari, jadval kataklari ham) */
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
export function docToPlainText(doc: EditorDoc | null | undefined): string {
  if (!doc) return '';
  return blockTexts(doc)
    .map((text) => text.replace(/\s+$/g, ''))
    .filter((text) => text !== '')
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
      const inline: EditorNode[] = [];
      paragraph.split('\n').forEach((line, index) => {
        if (index > 0) inline.push({ type: 'hardBreak' });
        if (line) inline.push({ type: 'text', text: line });
      });
      return { type: 'paragraph', content: inline };
    }),
  };
}

/** Kalitlar tartibiga bog'liq bo'lmagan taqqoslash (server JSON'ni boshqa tartibda qaytarishi mumkin) */
export function sameJson(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}
