import { docHasContent } from './editor-doc.js';
import type { EditorDoc, EditorNode } from './editor.schema.js';

/** Mahsulotning muharrir maydonlari (umumiy blok faqat shularda) */
export const PRODUCT_DOC_FIELDS = ['descriptionUz', 'descriptionRu', 'deliveryTermsUz', 'deliveryTermsRu'] as const;
export type ProductDocField = (typeof PRODUCT_DOC_FIELDS)[number];
export const fieldLang = (field: ProductDocField): 'uz' | 'ru' => (field.endsWith('Ru') ? 'ru' : 'uz');

const isDoc = (value: unknown): value is EditorDoc =>
  typeof value === 'object' && value !== null && (value as EditorDoc).type === 'doc' && Array.isArray((value as EditorDoc).content);

/** Hujjatdagi umumiy bloklar (faqat yuqori qavatda bo'ladi) */
export function sharedTemplateIds(doc: unknown): number[] {
  if (!isDoc(doc)) return [];
  return doc.content.flatMap((node) => (node.type === 'sharedBlock' && typeof node.attrs?.templateId === 'number' ? [node.attrs.templateId] : []));
}

/** Har bir umumiy blok o'rniga `replace` qaytargan tugunlar. Ko'rinadigan narsa qolmasa — null */
export function replaceSharedBlocks(doc: unknown, replace: (templateId: number, node: EditorNode) => EditorNode[]): EditorDoc | null {
  if (!isDoc(doc)) return null;
  const content = doc.content.flatMap((node) =>
    node.type === 'sharedBlock' && typeof node.attrs?.templateId === 'number' ? replace(node.attrs.templateId, node) : [node],
  );
  const next: EditorDoc = { type: 'doc', content };
  return docHasContent(next) ? next : null;
}

/** Shablon matni (til bo'yicha; ruschasi yo'q bo'lsa — o'zbekcha) umumiy blok ichiga */
export function filledBlock(templateId: number, template: { contentUz: unknown; contentRu: unknown }, lang: 'uz' | 'ru'): EditorNode {
  const source = lang === 'ru' && isDoc(template.contentRu) ? template.contentRu : template.contentUz;
  const content = isDoc(source) && source.content.length ? source.content : [{ type: 'paragraph' }];
  return { type: 'sharedBlock', attrs: { templateId }, content };
}

/** Qisqa ko'rinish (shablonlar ro'yxati uchun) */
export function plainText(doc: unknown, max = 120): string {
  const parts: string[] = [];
  const walk = (node: EditorNode) => {
    if (typeof node.text === 'string') parts.push(node.text);
    node.content?.forEach(walk);
    if (node.type !== 'text' && node.type !== 'hardBreak') parts.push(' ');
  };
  if (isDoc(doc)) walk(doc);
  const text = parts.join('').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
