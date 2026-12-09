import type { Editor, JSONContent } from '@tiptap/core';
import type { DialogState, UploadRequest } from './context';
import { fromEditorDoc } from './convert';
import { countCharacters, docHasContent, isEditorDoc, type EditorDoc, type EditorLang, type EditorNode } from './doc';
import type { EditorPendingInfo } from './types';

/*
 * Muharrirning React'dan tashqaridagi holati: formaga berish (kechiktirib), kutilayotgan so'rovlar va TipTap
 * kengaytmalari chaqiradigan funksiyalar. Kengaytmalar bir marta yaratiladi — ular shu obyekt orqali har doim
 * joriy funksiyalarni chaqiradi.
 */

/** O'zgarish formaga yozish to'xtagach (yoki uzluksiz yozishda — har soniyada) beriladi: katta matnda ham tez */
export const EMIT_DELAY_MS = 150;
export const EMIT_MAX_WAIT_MS = 1000;

export interface EditorActions {
  upload(request: UploadRequest): void;
  pasteHtml(html: string, at: number): void;
  openDialog(dialog: DialogState): void;
  pickImages(at?: number): void;
  insertTemplate(templateId: number, at: number): void;
  openTemplates(): void;
}

export interface EditorSettings {
  lang: EditorLang;
  sharedBlocks: boolean;
  allowTemplates: boolean;
  placeholder: string;
  onChange?(value: EditorDoc | null): void;
  onCount?(count: number): void;
  /** Kutilayotgan so'rovlar (rasm/video yuklash, nusxani tozalash, shablon) soni o'zgardi */
  onPendingChange?(count: number, info: EditorPendingInfo): void;
}

const noop = () => {};

/** Bir xil qiymatmi (bo'sh hujjat va null — bir xil) */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  const emptyA = !a || (isEditorDoc(a) && !docHasContent(a));
  const emptyB = !b || (isEditorDoc(b) && !docHasContent(b));
  if (emptyA && emptyB) return true;
  // Server (Postgres JSONB) kalitlar tartibini o'zgartiradi — tartibsiz solishtiriladi, aks holda saqlangandan keyin
  // qaytgan bir xil hujjat muharrirni qayta yuklardi (kursor boshiga sakraydi)
  return stableJson(a) === stableJson(b);
}

/**
 * Muharrir hujjatining «ko'rinishi» kaliti: oxiridagi bo'sh xatboshilarsiz (TipTap `TrailingNode` hujjat ro'yxat,
 * jadval yoki rasm bilan tugasa fokusda bo'sh xatboshi qo'shadi; sayt ham ularni chizmaydi), kalitlar tartibisiz.
 */
export function docKey(doc: EditorDoc | null): string {
  if (!doc) return 'null';
  const content = [...doc.content];
  const blank = (node: EditorNode | undefined) => node?.type === 'paragraph' && !node.content?.length;
  while (blank(content[content.length - 1])) content.pop();
  return content.length ? stableJson({ ...doc, content }) : 'null';
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export class EditorController {
  editor: Editor | null = null;
  /** Formaga oxirgi berilgan (yoki tashqaridan kelgan) qiymat */
  lastValue: unknown;
  /** `lastValue` muharrirda qanday ko'rinadi (`docKey`); hali muharrir yo'q bo'lsa — null */
  private lastKey: string | null = null;
  /**
   * Tashqaridan oxirgi kelgan qiymat (ochilgan, tiklangan, saqlangandan keyin qaytgan) va uning muharrirdagi ko'rinishi.
   * Muharrir shu ko'rinishga qaytsa (bekor qilish, fokusda TrailingNode qo'shgan bo'sh xatboshi) — formaga o'sha
   * qiymatning o'zi beriladi: forma uni «o'zgardi» deb bilmaydi (ADM-05 kalitlar tartibi bilan solishtiradi).
   */
  private origin: { value: unknown; key: string | null };
  actions: EditorActions = {
    upload: noop,
    pasteHtml: noop,
    openDialog: noop,
    pickImages: noop,
    insertTemplate: noop,
    openTemplates: noop,
  };
  settings: EditorSettings;
  /** Rasm tanlash oynasi qaysi joy uchun ochilgan */
  imagesAt: number | null = null;
  private dirty = false;
  private timer: number | null = null;
  private firstPending: number | null = null;
  private readonly requests = new Set<AbortController>();

  constructor(initial: unknown, settings: EditorSettings) {
    this.lastValue = initial;
    this.origin = { value: initial, key: null };
    this.settings = settings;
  }

  configure(settings: EditorSettings) {
    this.settings = settings;
  }

  setActions(actions: EditorActions) {
    this.actions = actions;
  }

  attach(editor: Editor | null) {
    this.editor = editor;
    // Yangi muharrir `lastValue` dan yaratilgan — uning ko'rinishi shu
    if (editor && !editor.isDestroyed && !this.dirty) {
      this.lastKey = this.editorKey(editor);
      this.origin = { value: this.lastValue, key: this.lastKey };
    }
  }

  setImagesAt(pos: number | null) {
    this.imagesAt = pos;
  }

  /**
   * Tashqaridan kelgan qiymat (forma tiklandi, qoralama tiklandi): formaga o'zimiz bergan qiymatdan farq qilsa —
   * muharrirga qo'yiladi (tarixga yozilmaydi, formaga qaytib berilmaydi).
   */
  receive(value: unknown, toContent: (value: unknown) => JSONContent | string) {
    const editor = this.editor;
    if (!editor || editor.isDestroyed || value === this.lastValue) return;
    if (sameValue(value, this.lastValue)) {
      // Muharrirdagi bilan bir xil (masalan, saqlangandan keyin server boshqa kalit tartibida qaytargan) — endi asl
      // qiymat shu obyekt
      this.lastValue = value;
      this.origin = { value, key: this.lastKey };
      return;
    }
    this.reset(value);
    editor.chain().setMeta('addToHistory', false).setContent(toContent(value), { emitUpdate: false }).run();
    this.lastKey = this.editorKey(editor);
    this.origin = { value, key: this.lastKey };
    this.settings.onCount?.(
      countCharacters(isEditorDoc(value) ? value : fromEditorDoc(editor.getJSON() as EditorNode)),
    );
  }

  /** Muharrirda o'zgarish bo'ldi — biroz kutib formaga */
  schedule() {
    this.dirty = true;
    const now = Date.now();
    this.firstPending ??= now;
    if (this.timer !== null) window.clearTimeout(this.timer);
    const wait = Math.min(EMIT_DELAY_MS, Math.max(0, this.firstPending + EMIT_MAX_WAIT_MS - now));
    this.timer = window.setTimeout(() => this.flush(), wait);
  }

  /** Kutilayotgan o'zgarish darhol formaga (fokus ketdi, oyna yopildi, saytda ko'rish) */
  flush() {
    this.clearTimer();
    const editor = this.editor;
    if (!this.dirty || !editor || editor.isDestroyed) return;
    this.dirty = false;
    const doc = fromEditorDoc(editor.getJSON() as EditorNode);
    const key = docKey(doc);
    this.settings.onCount?.(countCharacters(doc));
    // Tashqaridan kelgan holatga qaytdi — o'sha qiymat; formadagidan farqi yo'q bo'lsa — hech narsa berilmaydi
    const next = key === this.origin.key ? this.origin.value : doc;
    if (next === this.lastValue || key === this.lastKey) return;
    this.lastValue = next;
    this.lastKey = key;
    this.settings.onChange?.(next as EditorDoc | null);
  }

  /** Tashqaridan yangi qiymat keldi — muharrirdagi berilmagan o'zgarish endi kerak emas */
  reset(value: unknown) {
    this.clearTimer();
    this.dirty = false;
    this.lastValue = value;
  }

  /** Joriy hujjat (saytda ko'rish uchun) */
  currentDoc(): EditorDoc | null {
    this.flush();
    return this.editor && !this.editor.isDestroyed ? fromEditorDoc(this.editor.getJSON() as EditorNode) : null;
  }

  /**
   * So'rov (yuklash, tozalash, shablon) — muharrir yopilsa bekor qilinadi. Soni formaga aytiladi (`onPendingChange`):
   * forma saqlashni kutadi va sahifadan chiqishda so'raydi — natija hali hujjatda yo'q.
   */
  track(controller: AbortController): () => void {
    this.requests.add(controller);
    this.settings.onPendingChange?.(this.requests.size, { cancelled: false });
    return () => {
      if (!this.requests.delete(controller)) return;
      // Natija hujjatga qo'yildi — kutib turgan saqlashdan oldin formada bo'lsin
      this.flush();
      this.settings.onPendingChange?.(this.requests.size, { cancelled: false });
    };
  }

  dispose() {
    this.flush();
    const had = this.requests.size > 0;
    for (const controller of this.requests) controller.abort();
    this.requests.clear();
    // «Tugadi» emas: natija hujjatga tushmadi — forma kutib turgan saqlashni bajarmasin (foydalanuvchi chiqib ketdi)
    if (had) this.settings.onPendingChange?.(0, { cancelled: true });
  }

  private editorKey(editor: Editor): string {
    return docKey(fromEditorDoc(editor.getJSON() as EditorNode));
  }

  private clearTimer() {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    this.firstPending = null;
  }
}
