import { docHasContent, type EditorDoc, type EditorNode } from './doc';

/*
 * Saqlash formati (docs/editor.md) ↔ muharrir ichidagi ko'rinish. Ikki tugun muharrir ichida «bir butun» (atom)
 * bo'ladi va ichidagisini atributda saqlaydi:
 *   - `gallery` — saqlashda `content: image × 2–4`, muharrirda `attrs.images` (rasmlar galereya paneli orqali
 *     tahrirlanadi: 1 ta qolsa oddiy rasmga aylanadi — API qoidasi);
 *   - `sharedBlock` — saqlashda `content: [...]` (shablon matni), muharrirda `attrs.content` (matni shablon oynasida
 *     o'zgaradi, mahsulotda tahrirlanmaydi — API baribir shablonning joriy matnini qo'yadi).
 * Qolgan hamma tugun bir xil.
 */

/** Rasm atributlari — muharrir hamma kalitni yozadi (API `image` qoidasi har birini tekshiradi) */
export interface ImageAttrs {
  src: string;
  alt: string | null;
  title: string | null;
  caption: string | null;
  /** px (son) yoki «50%» */
  width: number | string | null;
  height: number | string | null;
  align: 'left' | 'center' | 'right' | null;
  mediaId: number | null;
}

export const IMAGE_ATTR_DEFAULTS: Omit<ImageAttrs, 'src'> = {
  alt: null,
  title: null,
  caption: null,
  width: null,
  height: null,
  align: null,
  mediaId: null,
};

export const imageAttrs = (attrs: Partial<ImageAttrs> & { src: string }): ImageAttrs => ({
  ...IMAGE_ATTR_DEFAULTS,
  ...attrs,
});

function mapContent(node: EditorNode, convert: (node: EditorNode) => EditorNode): EditorNode {
  return node.content ? { ...node, content: node.content.map(convert) } : node;
}

/** Saqlangan hujjat → muharrir (`setContent`) */
export function toEditorNode(node: EditorNode): EditorNode {
  if (node.type === 'gallery') {
    const images = (node.content ?? []).filter((child) => child.type === 'image').map((child) => child.attrs ?? {});
    return { type: 'gallery', attrs: { images } };
  }
  if (node.type === 'sharedBlock') {
    return {
      type: 'sharedBlock',
      attrs: { templateId: node.attrs?.templateId ?? null, content: node.content ?? [{ type: 'paragraph' }] },
    };
  }
  return mapContent(node, toEditorNode);
}

/** Muharrir JSON (`editor.getJSON()`) → saqlanadigan hujjat */
/**
 * Butun qatorlar birlashtirilganda prosemirror-tables katakchasiz qator qoldiradi (`rowspan` uni qoplaydi). API bunday
 * qatorni tashlab, `rowspan` ni o'zgartirmaydi — jadval buzilardi. Shu yerda bo'sh qatorlar olib tashlanadi va
 * ularni qoplagan kataklarning `rowspan` i shuncha kamayadi.
 */
function withoutEmptyRows(table: EditorNode): EditorNode {
  const rows = table.content ?? [];
  const empty = rows.map((row) => !(row.content ?? []).length);
  if (!empty.some(Boolean)) return table;
  const content = rows.flatMap((row, index) => {
    if (empty[index]) return [];
    const cells = (row.content ?? []).map((cell) => {
      const span = Number(cell.attrs?.rowspan ?? 1);
      let removed = 0;
      for (let next = index + 1; next < index + span && next < rows.length; next += 1) if (empty[next]) removed += 1;
      return removed ? { ...cell, attrs: { ...cell.attrs, rowspan: span - removed } } : cell;
    });
    return [{ ...row, content: cells }];
  });
  return { ...table, content };
}

export function fromEditorNode(node: EditorNode): EditorNode {
  if (node.type === 'table') return withoutEmptyRows(mapContent(node, fromEditorNode));
  if (node.type === 'gallery') {
    const images = Array.isArray(node.attrs?.images) ? (node.attrs.images as Record<string, unknown>[]) : [];
    return { type: 'gallery', content: images.map((attrs) => ({ type: 'image', attrs })) };
  }
  if (node.type === 'sharedBlock') {
    const content = Array.isArray(node.attrs?.content) ? (node.attrs.content as EditorNode[]) : [];
    return {
      type: 'sharedBlock',
      attrs: { templateId: node.attrs?.templateId },
      content: content.length ? content : [{ type: 'paragraph' }],
    };
  }
  return mapContent(node, fromEditorNode);
}

export const toEditorDoc = (doc: EditorDoc): EditorNode => toEditorNode(doc);

/** Muharrir JSON → maydon qiymati: ko'rinadigan narsa bo'lmasa `null` (API ham shunday saqlaydi) */
export function fromEditorDoc(json: EditorNode): EditorDoc | null {
  const doc = fromEditorNode(json) as EditorDoc;
  return docHasContent(doc) ? { type: 'doc', content: doc.content ?? [] } : null;
}
