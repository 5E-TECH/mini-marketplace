import type { Editor } from '@tiptap/core';
import { createContext, useContext, type CSSProperties } from 'react';
import type { ImageAttrs } from './convert';
import type { EditorLang } from './doc';
import type { EditorMedia, TemplateSummary } from './editor-api';

/** Muharrir oynalari: qaysi biri ochiq va qaysi tugun uchun (`pos` — tahrirlanayotgan tugun joyi) */
export type DialogState =
  | { kind: 'link' }
  | { kind: 'video'; pos?: number }
  | { kind: 'button'; pos?: number }
  | { kind: 'image'; attrs: ImageAttrs; onSave(attrs: ImageAttrs): void }
  | { kind: 'saveTemplate' }
  | { kind: 'template'; templateId: number | null };

export interface UploadRequest {
  files: File[];
  kind: 'image' | 'video';
  /** Natija shu joyga qo'yiladi; berilmasa — `onDone` o'zi qo'yadi (galereyaga qo'shish) */
  at?: number;
  /** `at` dagi video tuguni yuklangan fayl bilan almashtiriladi (yuklanmasa — o'zgarmaydi) */
  replace?: boolean;
  onDone?(media: EditorMedia[]): void;
  onProgress?(fraction: number | null): void;
  /** Yuklanmadi (xabar muharrirning o'zi ko'rsatadi) */
  onFail?(): void;
}

/**
 * Muharrir ichidagi ko'rinishlar (rasm, galereya, tugma, umumiy blok…) uchun xizmatlar: oynalar, yuklash, shablonlar.
 * Tugun ko'rinishlari `EditorContent` ichida chiziladi — kontekst ularga yetadi.
 */
export interface EditorUi {
  editor: Editor;
  lang: EditorLang;
  sharedBlocks: boolean;
  openDialog(dialog: DialogState): void;
  upload(request: UploadRequest): void;
  /** Shablonlar ro'yxati (umumiy blok nomi uchun); yuklanmagan bo'lsa — yuklaydi */
  templates: TemplateSummary[] | null;
  loadTemplates(): void;
}

/**
 * Yashirin fayl maydoni. Faqat `hidden` yetmaydi: antd Form.Item ichida `input[type=file] { display: block }`
 * qoidasi uni ko'rsatib qo'yadi (muharrir forma maydoni bo'lganda «Choose Files» chiqib qoladi).
 */
export const HIDDEN_INPUT: CSSProperties = { display: 'none' };

export const EditorUiContext = createContext<EditorUi | null>(null);

export function useEditorUi(): EditorUi {
  const ui = useContext(EditorUiContext);
  if (!ui) throw new Error('useEditorUi: RichEditor ichida emas');
  return ui;
}
