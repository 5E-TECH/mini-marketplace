/*
 * Kengaytirilgan matn muharriri (ADM-06) — ommaviy qism. Bu fayldagi hamma narsa yengil: TipTap faqat `RichEditor`
 * ekranga chiqqanda alohida bo'lak bo'lib yuklanadi.
 *
 *   <Form.Item name="descriptionUz"><RichEditor label="To'liq tavsif" lang="uz" sharedBlocks /></Form.Item>
 */
export { RichEditor, RichEditorSkeleton } from './RichEditor';
export { RichEditorTabs, type RichEditorTabsProps, type RichEditorTabsValue } from './RichEditorTabs';
export { useEditorAutosave, type EditorAutosaveOptions, type EditorBackup } from './useEditorAutosave';
export { refreshTemplates } from './templates/store';
export type { EditorPendingInfo, EditorSaveStatus, EditorVariant, RichEditorProps } from './types';
export {
  countCharacters,
  docHasContent,
  formatCount,
  isEditorDoc,
  plainText,
  type EditorContent,
  type EditorDoc,
  type EditorLang,
  type EditorNode,
} from './doc';
