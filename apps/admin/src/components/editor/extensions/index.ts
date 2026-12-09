import { Extension, type AnyExtension } from '@tiptap/core';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { TextAlign } from '@tiptap/extension-text-align';
import { Placeholder } from '@tiptap/extensions';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { StarterKit } from '@tiptap/starter-kit';
import type { EditorController } from '../controller';
import { insertBlockAt } from '../operations';
import { buildSlashItems } from '../slash-items';
import { templatesStore } from '../templates/store';
import {
  cleanHtmlOffline,
  cleanPastedText,
  createDropHandler,
  createPasteHandler,
  type ClipboardHandlers,
} from './clipboard';
import { EditorLink, HighlightColor, TextColor } from './marks';
import {
  Callout,
  createDocument,
  EditorButton,
  FaqContent,
  FaqDetails,
  FaqSummary,
  Gallery,
  ImageNode,
  Instagram,
  SharedBlock,
  VideoFile,
  Youtube,
} from './nodes';
import { PendingInserts } from './pending';
import { createSlashCommand, type SlashItem, type SlashStore } from './slash';

/**
 * Muharrir kengaytmalari — docs/editor.md dagi tugunlar va belgilar, boshqa hech narsa (kod bloki, shrift, o'lcham
 * yo'q: API ularni baribir olib tashlaydi). `sharedBlocks` — umumiy blok (faqat mahsulot matnida).
 */
/** Katak: `colspan`, `rowspan`, `colwidth` (API sxemasi). TipTap'ning `align` atributi API'da yo'q — olib tashlangan */
function withoutAlign<T extends typeof TableCell | typeof TableHeader>(node: T): T {
  return node.extend({
    addAttributes() {
      const { align: _align, ...rest } = (this.parent?.() ?? {}) as Record<string, unknown>;
      return rest as ReturnType<NonNullable<typeof this.parent>>;
    },
  }) as T;
}

const EditorTableCell = withoutAlign(TableCell);
const EditorTableHeader = withoutAlign(TableHeader);

export function buildExtensions(sharedBlocks: boolean, slashStore: SlashStore, ctl: EditorController): AnyExtension[] {
  const clipboard: ClipboardHandlers = {
    uploadFiles: (files, kind, at) => ctl.actions.upload({ files, kind, at }),
    pasteHtml: (html, at) => ctl.actions.pasteHtml(html, at),
    insertEmbed: (node, at) => {
      if (ctl.editor) insertBlockAt(ctl.editor, at, node);
    },
  };

  const slashItems = (): SlashItem[] => {
    const allow = ctl.settings.allowTemplates;
    if (allow) templatesStore.load();
    const items = buildSlashItems(allow ? templatesStore.get().items : null, {
      pickImages: (at) => ctl.actions.pickImages(at),
      openVideo: () => ctl.actions.openDialog({ kind: 'video' }),
      openButton: () => ctl.actions.openDialog({ kind: 'button' }),
      openTemplates: () => ctl.actions.openTemplates(),
      insertTemplate: (templateId, at) => ctl.actions.insertTemplate(templateId, at),
    });
    return allow ? items : items.filter((item) => !item.id.startsWith('template'));
  };

  const behaviour = Extension.create({
    name: 'admBehaviour',
    addKeyboardShortcuts() {
      return {
        'Mod-k': () => {
          ctl.actions.openDialog({ kind: 'link' });
          return true;
        },
      };
    },
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey('admSaveKey'),
          props: {
            handleDOMEvents: {
              // Ctrl+S / ⌘S — sahifa (mahsulot formasi) saqlaydi: oxirgi yozilgan harflar ham undan oldin formada
              // bo'lsin (odatda formaga 150 ms dan keyin beriladi). Tugma sahifaga o'tadi (false)
              keydown: (_view, event) => {
                const s = event.code === 'KeyS' || (typeof event.key === 'string' && event.key.toLowerCase() === 's');
                if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && s) ctl.flush();
                return false;
              },
            },
          },
        }),
        new Plugin({
          key: new PluginKey('admClipboard'),
          props: {
            handlePaste: createPasteHandler(clipboard),
            handleDrop: createDropHandler(clipboard),
            // ProseMirror o'zi o'qiydigan HTML (muharrir nusxasi, `data-pm-slice` li boshqa dastur) ham tozalanadi
            transformPastedHTML: (html) => cleanHtmlOffline(html),
            // Oddiy matn (Notepad, .tsv): API `cleanText` kabi — tab va maxsus bo'shliqlar → probel, boshqaruv belgilari
            // olib tashlanadi; qator ko'chishi qoladi (paragraflar)
            transformPastedText: (text) => cleanPastedText(text),
          },
        }),
      ];
    },
  });

  return [
    StarterKit.configure({
      document: false,
      heading: { levels: [2, 3, 4] },
      code: false,
      codeBlock: false,
      link: false,
      undoRedo: { depth: 300 },
      dropcursor: { color: '#1f3a2e', width: 2 },
    }),
    createDocument(sharedBlocks),
    TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right'] }),
    TextColor,
    HighlightColor,
    EditorLink,
    Table.configure({ resizable: false }),
    TableRow,
    EditorTableHeader,
    EditorTableCell,
    FaqDetails.configure({ persist: false }),
    FaqSummary,
    FaqContent,
    Callout,
    ImageNode,
    Gallery,
    Youtube,
    Instagram,
    VideoFile,
    EditorButton,
    ...(sharedBlocks ? [SharedBlock] : []),
    Placeholder.configure({
      includeChildren: true,
      placeholder: ({ node, editor }) => {
        if (node.type.name === 'detailsSummary') return 'Savol';
        if (node.type.name === 'heading') return 'Sarlavha';
        return editor.isEmpty ? ctl.settings.placeholder : '';
      },
    }),
    PendingInserts,
    createSlashCommand(slashStore, slashItems, (listener) => templatesStore.subscribe(listener)),
    behaviour,
  ];
}
