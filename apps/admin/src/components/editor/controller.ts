import type { Editor, JSONContent } from '@tiptap/core';
import type { DialogState, UploadRequest } from './context';
import { fromEditorDoc } from './convert';
import { countCharacters, docHasContent, isEditorDoc, type EditorDoc, type EditorLang, type EditorNode } from './doc';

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
      this.lastValue = value;
      return;
    }
    this.reset(value);
    editor.chain().setMeta('addToHistory', false).setContent(toContent(value), { emitUpdate: false }).run();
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
    const next = fromEditorDoc(editor.getJSON() as EditorNode);
    this.lastValue = next;
    this.settings.onCount?.(countCharacters(next));
    this.settings.onChange?.(next);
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

  /** So'rov (yuklash, tozalash) — muharrir yopilsa bekor qilinadi */
  track(controller: AbortController): () => void {
    this.requests.add(controller);
    return () => {
      this.requests.delete(controller);
    };
  }

  dispose() {
    this.flush();
    for (const controller of this.requests) controller.abort();
    this.requests.clear();
  }

  private clearTimer() {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    this.firstPending = null;
  }
}
