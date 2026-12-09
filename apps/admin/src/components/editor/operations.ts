import type { Editor } from '@tiptap/core';
import { DOMParser as PMDOMParser, Fragment, Slice, type Node as PMNode } from '@tiptap/pm/model';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { imageAttrs, toEditorNode } from './convert';
import type { EditorNode } from './doc';
import { EDITOR_LIMITS } from './doc';
import type { EditorMedia } from './editor-api';
import { cleanHtmlOffline } from './extensions/clipboard';

/*
 * Muharrirga qo'shish amallari (yuklangan rasm, tozalangan nusxa, shablon). React'ga bog'liq emas — testlanadi.
 */

const clamp = (editor: Editor, pos: number) => Math.max(0, Math.min(pos, editor.state.doc.content.size));

/** n ta rasm → galereyalar (2–4 tadan, teng bo'lib): 5 → 3 + 2, 9 → 3 + 3 + 3. Bitta — oddiy rasm */
export function groupSizes(count: number): number[] {
  if (count <= 1) return count === 1 ? [1] : [];
  const groups = Math.ceil(count / EDITOR_LIMITS.galleryMax);
  const base = Math.floor(count / groups);
  const extra = count % groups;
  return Array.from({ length: groups }, (_, index) => base + (index < extra ? 1 : 0));
}

/** Yuklangan fayllar → bloklar: rasmlar galereyaga (2–4), videolar alohida */
export function mediaNodes(media: EditorMedia[]): EditorNode[] {
  const images = media
    .filter((item) => item.kind === 'image')
    .map((item) => imageAttrs({ src: item.url, mediaId: item.id }));
  const nodes: EditorNode[] = [];
  let index = 0;
  for (const size of groupSizes(images.length)) {
    const group = images.slice(index, index + size);
    index += size;
    nodes.push(size === 1 ? { type: 'image', attrs: { ...group[0] } } : { type: 'gallery', attrs: { images: group } });
  }
  for (const item of media) {
    if (item.kind === 'video') nodes.push({ type: 'video', attrs: { src: item.url, poster: null } });
  }
  return nodes;
}

/** Hujjat bo'lagini `pos` ga qo'yadi (nusxalab qo'yish kabi: birinchi paragraf joriy qatorga qo'shiladi) */
export function insertSlice(editor: Editor, pos: number, content: Fragment): boolean {
  if (!content.size) return false;
  const at = clamp(editor, pos);
  const { selection } = editor.state;
  // Admin kutib turgan bo'lsa (kursor o'sha joyda) — kursor qo'yilgan matn oxiriga o'tadi
  const followCursor = selection.empty && selection.from === at;
  const tr = editor.state.tr;
  tr.replaceRange(at, at, Slice.maxOpen(content, true));
  if (followCursor) {
    const end = tr.mapping.map(at);
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(end, tr.doc.content.size)), -1));
    tr.scrollIntoView();
  }
  editor.view.dispatch(tr);
  return true;
}

/** Saqlash formatidagi bloklar (API tozalagan) → muharrir */
export function insertNodes(editor: Editor, pos: number, nodes: EditorNode[]): boolean {
  const allowShared = Boolean(editor.schema.nodes.sharedBlock);
  const prepared = nodes
    .map(toEditorNode)
    // Umumiy blok faqat mahsulot matnida: boshqa joyda — ichidagi matn
    .flatMap((node) =>
      node.type === 'sharedBlock' && !allowShared
        ? ((node.attrs?.content as EditorNode[] | undefined) ?? []).map(toEditorNode)
        : [node],
    );
  let fragment: Fragment;
  try {
    fragment = Fragment.fromArray(prepared.map((node) => editor.schema.nodeFromJSON(node)));
  } catch {
    return false;
  }
  return insertSlice(editor, pos, fragment);
}

/** Internet yo'q: brauzerda tozalangan HTML (faqat muharrir taniydigan teglar qoladi) */
export function insertHtmlLocally(editor: Editor, pos: number, html: string): boolean {
  // DOMParser hujjati «o'lik»: rasm yuklanmaydi, skript ishlamaydi
  const body = new DOMParser().parseFromString(cleanHtmlOffline(html), 'text/html').body;
  const slice = PMDOMParser.fromSchema(editor.schema).parseSlice(body);
  return insertSlice(editor, pos, slice.content);
}

/** Blok qo'shilgandan keyin: kursor uning birinchi matn qatoriga (savol-javob sarlavhasi, eslatma ichi) */
export function focusTextblockFrom(editor: Editor, from: number) {
  const { doc } = editor.state;
  const start = clamp(editor, from);
  let target: number | null = null;
  doc.nodesBetween(start, doc.content.size, (node, pos) => {
    if (target !== null) return false;
    if (node.isTextblock) {
      if (pos >= start) target = pos + 1;
      return false;
    }
    return true;
  });
  if (target !== null) editor.chain().focus().setTextSelection(target).run();
}

/**
 * Umumiy blok faqat hujjatning yuqori qavatida: kursor ro'yxat yoki eslatma ichida bo'lsa — o'sha blokdan keyin.
 * Bo'sh paragrafda bo'lsa — paragraf o'rniga.
 */
export function topLevelRange(editor: Editor, pos: number): { from: number; to: number } {
  const $pos = editor.state.doc.resolve(clamp(editor, pos));
  if ($pos.depth === 0) return { from: $pos.pos, to: $pos.pos };
  const top = $pos.node(1);
  const start = $pos.before(1);
  if (top.type.name === 'paragraph' && top.content.size === 0) return { from: start, to: start + top.nodeSize };
  return { from: start + top.nodeSize, to: start + top.nodeSize };
}

/**
 * Blok (rasm, video, tugma) qayerga tushadi: bo'sh paragraf o'rniga, qator oxirida — qatordan keyin, boshida — oldin
 * (ortiqcha bo'sh qator qolmaydi), matn o'rtasida — qator ikkiga bo'linadi.
 */
export function blockRange(editor: Editor, pos: number, type = 'paragraph'): { from: number; to: number } {
  const $pos = editor.state.doc.resolve(clamp(editor, pos));
  const parent = $pos.parent;
  const nodeType = editor.schema.nodes[type];
  if ($pos.depth > 0 && parent.isTextblock && nodeType) {
    const container = $pos.node(-1);
    const index = $pos.index(-1);
    const fits = (from: number, to: number) => container.canReplaceWith(from, to, nodeType);
    if (parent.type.name === 'paragraph' && parent.content.size === 0 && fits(index, index + 1)) {
      return { from: $pos.before(), to: $pos.after() };
    }
    if ($pos.parentOffset === parent.content.size && fits(index + 1, index + 1)) {
      return { from: $pos.after(), to: $pos.after() };
    }
    if ($pos.parentOffset === 0 && fits(index, index)) return { from: $pos.before(), to: $pos.before() };
  }
  return { from: $pos.pos, to: $pos.pos };
}

/**
 * Kursor turgan joyga blok (`blockRange`). Kursor blokdan keyinga o'tadi: keyingi blok (masalan, ikkinchi tugma)
 * undan keyin tushadi, hujjat oxirida bo'lsa — yozishni davom ettirish uchun bo'sh qator.
 */
export function insertBlockAt(editor: Editor, pos: number, node: EditorNode) {
  const range = blockRange(editor, pos, node.type);
  editor
    .chain()
    .focus()
    .insertContentAt(range, node)
    .command(({ tr }) => {
      const after = Math.min(tr.mapping.map(range.to, 1), tr.doc.content.size);
      const paragraph = tr.doc.type.schema.nodes.paragraph;
      if (after === tr.doc.content.size && paragraph) tr.insert(after, paragraph.create());
      tr.setSelection(Selection.near(tr.doc.resolve(after), 1)).scrollIntoView();
      return true;
    })
    .run();
}

/** Hujjatdagi shu shablonning umumiy bloklari (yangilash/olib tashlash uchun) */
export function sharedBlockPositions(doc: PMNode, templateId: number): Array<{ pos: number; node: PMNode }> {
  const found: Array<{ pos: number; node: PMNode }> = [];
  doc.forEach((node, offset) => {
    if (node.type.name === 'sharedBlock' && node.attrs.templateId === templateId) found.push({ pos: offset, node });
  });
  return found;
}

/**
 * Shablon tahrirlandi yoki o'chirildi: ochiq muharrirdagi umumiy bloklar ham (API saqlangan mahsulotlarda xuddi
 * shunday qiladi). Tarixga yozilmaydi va forma «o'zgardi» bo'lmaydi — bu admin yozgan narsa emas.
 */
export function syncSharedBlocks(
  editor: Editor,
  templateId: number,
  change: { content: EditorNode[] } | { remove: 'keep' | 'remove' },
) {
  const found = sharedBlockPositions(editor.state.doc, templateId);
  if (!found.length) return;
  const tr = editor.state.tr;
  for (const { pos, node } of found.reverse()) {
    if ('content' in change) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, content: change.content });
    } else if (change.remove === 'remove') {
      tr.delete(pos, pos + node.nodeSize);
    } else {
      const content = ((node.attrs.content as EditorNode[] | null) ?? []).map(toEditorNode);
      try {
        tr.replaceWith(
          pos,
          pos + node.nodeSize,
          Fragment.fromArray(content.map((item) => editor.schema.nodeFromJSON(item))),
        );
      } catch {
        tr.delete(pos, pos + node.nodeSize);
      }
    }
  }
  const paragraph = editor.schema.nodes.paragraph;
  if (tr.doc.childCount === 0 && paragraph) tr.insert(0, paragraph.create());
  tr.setMeta('addToHistory', false);
  // Matn yangilanishi — forma «o'zgardi» bo'lmaydi (API saqlashda baribir shablonning joriy matnini qo'yadi).
  // O'chirish esa hujjatni o'zgartiradi — formaga ham boradi
  if ('content' in change) tr.setMeta('preventUpdate', true);
  editor.view.dispatch(tr);
}

/** Matn tanlangan bo'lsa — tanlangan qism, aks holda butun hujjat (shablon sifatida saqlash uchun) */
export function selectionOrDoc(editor: Editor): EditorNode[] {
  const { selection, doc } = editor.state;
  if (!selection.empty && selection instanceof TextSelection) {
    // `cut` — ota bloklari (paragraf, ro'yxat) bilan birga
    return (doc.cut(selection.from, selection.to).toJSON() as EditorNode).content ?? [];
  }
  return (editor.getJSON() as EditorNode).content ?? [];
}
