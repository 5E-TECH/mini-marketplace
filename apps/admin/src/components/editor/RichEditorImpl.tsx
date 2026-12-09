import type { Editor, JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { App, Button, ConfigProvider } from 'antd';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { errorMessage, isAbortError, isUnavailable } from '@/api/client';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { EditorUiContext, HIDDEN_INPUT, type DialogState, type EditorUi, type UploadRequest } from './context';
import { EditorController } from './controller';
import { fromEditorDoc, toEditorNode } from './convert';
import { ButtonDialog, ImageDialog, LinkDialog, VideoDialog } from './dialogs';
import {
  countCharacters,
  docHasContent,
  formatCount,
  isEditorDoc,
  LANG_LABEL,
  type EditorContent as EditorValue,
  type EditorDoc,
  type EditorNode,
} from './doc';
import { cleanContent, MEDIA_LIMITS, mediaFileProblem, templatesApi, uploadEditorMedia } from './editor-api';
import { prepareHtml } from './extensions/clipboard';
import { buildExtensions } from './extensions';
import { addPending, setPendingProgress, takePending } from './extensions/pending';
import { createSlashStore } from './extensions/slash';
import { CopyIcon, DesktopIcon, PhoneFrameIcon } from './icons';
import {
  blockRange,
  insertHtmlLocally,
  insertNodes,
  mediaNodes,
  selectionOrDoc,
  syncSharedBlocks,
  topLevelRange,
} from './operations';
import { PreviewDialog } from './PreviewDialog';
import type { PreviewMode } from './preview/SiteRichText';
import { SlashMenu } from './SlashMenu';
import { TemplateDialog, type TemplateDraft } from './templates/TemplateDialog';
import { TemplatesDrawer } from './templates/TemplatesDrawer';
import { templatesStore, useTemplates } from './templates/store';
import { Toolbar } from './Toolbar';
import type { EditorSaveStatus, RichEditorProps } from './types';
import { useKeyboardInset } from './useKeyboardInset';
import './preview/site-rich-text.css';
import './editor.css';

const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/svg+xml';

const COPY_FROM: Record<string, string> = { uz: 'Oʻzbekchadan nusxa', ru: 'Ruschadan nusxa' };

const DEFAULT_PLACEHOLDER = 'Matnni yozing yoki «/» bilan blok qoʻshing…';

/** Almashtiriladigan video tugunlari */
const VIDEO_NODES = new Set(['video', 'youtube', 'instagram']);

export interface RichEditorImplProps extends RichEditorProps {
  /** Shablonlar (shablon oynasidagi muharrirda — yo'q) */
  allowTemplates?: boolean;
}

const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

/** Umumiy blok faqat mahsulot matnida: boshqa joyda (shablon, sahifa) — ichidagi matn */
const flattenShared = (nodes: EditorNode[]): EditorNode[] =>
  nodes.flatMap((node) => (node.type === 'sharedBlock' ? (node.content ?? []) : [node]));

/**
 * Maydon qiymati → muharrir: hujjat (galereya va umumiy blok — muharrir ko'rinishida) yoki eski HTML. Sxemada
 * yo'q tugun muharrirni bo'shatib qo'ymasin — umumiy blok kerak bo'lmagan joyda matnga aylanadi.
 */
function editorContent(value: EditorValue | null | undefined, sharedBlocks: boolean): JSONContent | string {
  if (isEditorDoc(value)) {
    const content = sharedBlocks ? value.content : flattenShared(value.content);
    return content.length ? (toEditorNode({ type: 'doc', content }) as JSONContent) : EMPTY_DOC;
  }
  if (typeof value === 'string' && value.trim()) return value;
  return EMPTY_DOC;
}

/** Boshqa tildan olingan umumiy bloklar matnisiz qo'yiladi — ko'rinishi shu tildagi matnni o'zi oladi */
function withoutSharedText(content: JSONContent | string): JSONContent | string {
  if (typeof content === 'string') return content;
  return {
    ...content,
    content: content.content?.map((node) =>
      node.type === 'sharedBlock' ? { ...node, attrs: { ...node.attrs, content: [] } } : node,
    ),
  };
}

function statusText(status: EditorSaveStatus | undefined): { text: string; tone?: 'danger' | 'warning' } | null {
  if (!status) return null;
  const time = (at: string) => new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  switch (status.kind) {
    case 'idle':
      return null;
    case 'saving':
      return { text: 'Saqlanmoqda…' };
    case 'saved':
      return {
        text: status.where === 'server' ? `Avtosaqlandi ${time(status.at)}` : `Qurilmada saqlandi ${time(status.at)}`,
      };
    case 'offline':
      return {
        text: `Internet yoʻq — ${time(status.at)} da qurilmada saqlandi, aloqa tiklanganda yuboriladi`,
        tone: 'warning',
      };
    case 'failed':
      return { text: status.message, tone: 'danger' };
  }
}

/**
 * Kengaytirilgan matn muharriri (TipTap). Boshqariladigan: `value` → hujjat, `onChange` → toza hujjat (yoki null).
 * Saqlash formati — docs/editor.md (API BE-13 shu hujjatni tozalab saqlaydi, sayt FE-12 shu bilan chizadi).
 * Og'ir bo'lak: `RichEditor` uni kerak bo'lganda yuklaydi (asosiy bo'lakka tushmaydi).
 */
export function RichEditorImpl({
  value,
  onChange,
  onBlur,
  id,
  label,
  lang,
  placeholder = DEFAULT_PLACEHOLDER,
  rows = 8,
  title,
  extra,
  variant = 'product',
  sharedBlocks = false,
  copyFrom,
  status,
  disabled: disabledProp,
  onPendingChange,
  invalid: invalidProp = false,
  'aria-invalid': ariaInvalid,
  'aria-describedby': describedBy,
  'aria-required': ariaRequired,
  allowTemplates = true,
}: RichEditorImplProps) {
  const invalid = invalidProp || ariaInvalid === true || ariaInvalid === 'true';
  // `<Form disabled>` (masalan, o'chirilgan mahsulot) — Form.Item `disabled` ni bermaydi, kontekstdan o'qiladi
  const { componentDisabled } = ConfigProvider.useConfig();
  const disabled = disabledProp ?? componentDisabled ?? false;
  const { message, modal } = App.useApp();
  const reactId = useId();
  const editorId = id ?? `adm-re-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [count, setCount] = useState(() => countCharacters(isEditorDoc(value) ? value : null));
  const [ctl] = useState(
    () =>
      new EditorController(value, {
        lang,
        sharedBlocks,
        allowTemplates,
        placeholder,
        onChange,
        onCount: setCount,
        onPendingChange,
      }),
  );
  const [slashStore] = useState(createSlashStore);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templateDialog, setTemplateDialog] = useState<{ id: number | null; draft?: TemplateDraft } | null>(null);
  const [preview, setPreview] = useState<{ mode: PreviewMode; doc: EditorDoc | null } | null>(null);
  const [canvas, setCanvas] = useState<PreviewMode>('desktop');
  const [focused, setFocused] = useState(false);
  const templates = useTemplates();
  const isMobile = useIsMobile();
  const keyboardInset = useKeyboardInset(focused && isMobile);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  /** Oyna yopilgach fokus qayerga qaytadi (oynalar shartli chiziladi — rc-dialog o'zi qaytarmaydi) */
  const focusAfterClose = useRef<'editor' | 'preview' | null>(null);

  useLayoutEffect(() => {
    ctl.configure({ lang, sharedBlocks, allowTemplates, placeholder, onChange, onCount: setCount, onPendingChange });
  }, [ctl, lang, sharedBlocks, allowTemplates, placeholder, onChange, onPendingChange]);

  // Kengaytmalar bir marta (hujjat tuzilishi faqat `sharedBlocks` ga bog'liq); funksiyalarni `ctl` dan oladi
  const extensions = useMemo(() => buildExtensions(sharedBlocks, slashStore, ctl), [sharedBlocks, slashStore, ctl]);
  // Boshlang'ich matn — faqat muharrir yaratilganda kerak (keyingi o'zgarishlar pastdagi effekt orqali)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialContent = useMemo(() => editorContent(value, sharedBlocks), [sharedBlocks]);

  const editor = useEditor(
    {
      extensions,
      content: initialContent,
      editable: !disabled,
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
      editorProps: {
        attributes: {
          id: editorId,
          class: 'adm-re-content',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': label,
          'aria-invalid': invalid ? 'true' : 'false',
          lang,
          spellcheck: 'true',
        },
        scrollMargin: { top: 96, bottom: 120, left: 0, right: 0 },
        scrollThreshold: { top: 96, bottom: 120, left: 0, right: 0 },
      },
      onUpdate: () => ctl.schedule(),
      onFocus: () => setFocused(true),
      onBlur: () => {
        ctl.flush();
        setFocused(false);
        onBlur?.();
      },
    },
    [extensions],
  );

  useLayoutEffect(() => {
    ctl.attach(editor);
  }, [ctl, editor]);

  /* ---------- Yuklash, tozalash, qo'yish ---------- */

  const upload = useCallback(
    (request: UploadRequest) => {
      if (!editor || editor.isDestroyed) return;
      const problems: string[] = [];
      const files = request.files.filter((file) => {
        const problem = mediaFileProblem(file, request.kind);
        if (problem) problems.push(problem);
        return !problem;
      });
      if (problems.length) message.error(problems.join('. '));
      if (!files.length) {
        request.onFail?.();
        return;
      }
      for (let index = 0; index < files.length; index += MEDIA_LIMITS.filesPerUpload) {
        const batch = files.slice(index, index + MEDIA_LIMITS.filesPerUpload);
        const label =
          request.kind === 'video'
            ? 'Video yuklanmoqda…'
            : batch.length > 1
              ? `${batch.length} ta rasm yuklanmoqda…`
              : 'Rasm yuklanmoqda…';
        const at = request.at === undefined ? null : Math.min(request.at, editor.state.doc.content.size);
        const pendingId = at === null ? null : addPending(editor.view, at, label);
        const controller = new AbortController();
        const untrack = ctl.track(controller);
        uploadEditorMedia(batch, {
          signal: controller.signal,
          onProgress: (fraction) => {
            if (pendingId) setPendingProgress(editor.view, pendingId, fraction);
            request.onProgress?.(fraction);
          },
        })
          .then((media) => {
            const pos = pendingId ? takePending(editor.view, pendingId) : null;
            if (request.onDone) request.onDone(media);
            else if (pos !== null && !editor.isDestroyed) {
              const nodes = mediaNodes(media);
              // Almashtirish: eski video yuklash muvaffaqiyatli tugagandagina olib tashlanadi
              const old = request.replace ? editor.state.doc.nodeAt(pos) : null;
              const range =
                old && VIDEO_NODES.has(old.type.name)
                  ? { from: pos, to: pos + old.nodeSize }
                  : blockRange(editor, pos, nodes[0]?.type);
              editor.chain().insertContentAt(range, nodes, { updateSelection: false }).run();
            }
          })
          .catch((error: unknown) => {
            if (pendingId) takePending(editor.view, pendingId);
            request.onProgress?.(null);
            if (isAbortError(error)) return;
            message.error(`Yuklanmadi: ${errorMessage(error)}`);
            request.onFail?.();
          })
          .finally(untrack);
      }
    },
    [ctl, editor, message],
  );

  const pasteHtml = useCallback(
    (html: string, at: number) => {
      if (!editor || editor.isDestroyed) return;
      const prepared = prepareHtml(html);
      const local = (pos: number, reason: string) => {
        if (insertHtmlLocally(editor, pos, prepared)) message.warning(reason);
      };
      if (!navigator.onLine) {
        local(at, 'Internet yoʻq — nusxa shu yerda tozalandi');
        return;
      }
      const pendingId = addPending(editor.view, at, 'Matn tozalanmoqda…');
      const controller = new AbortController();
      const untrack = ctl.track(controller);
      cleanContent(prepared, { product: sharedBlocks, signal: controller.signal })
        .then(({ doc, removed }) => {
          const pos = takePending(editor.view, pendingId);
          if (pos === null) return;
          if (!doc) {
            message.info('Nusxada qoʻyiladigan matn yoki rasm yoʻq');
            return;
          }
          if (!insertNodes(editor, pos, doc.content)) local(pos, 'Nusxa shu yerda tozalandi');
          if (removed.length) {
            message.info(`Nusxadan olib tashlandi: ${removed.map((item) => item.message).join('; ')}`);
          }
        })
        .catch((error: unknown) => {
          const pos = takePending(editor.view, pendingId);
          if (isAbortError(error) || pos === null) return;
          local(
            pos,
            isUnavailable(error)
              ? 'Server javob bermadi — nusxa shu yerda tozalandi'
              : `${errorMessage(error)} — nusxa shu yerda tozalandi`,
          );
        })
        .finally(untrack);
    },
    [ctl, editor, message, sharedBlocks],
  );

  const insertTemplate = useCallback(
    (templateId: number, at: number) => {
      if (!editor || editor.isDestroyed) return;
      const pendingId = addPending(editor.view, at, 'Shablon qoʻyilmoqda…');
      const controller = new AbortController();
      const untrack = ctl.track(controller);
      templatesApi
        .get(templateId, controller.signal)
        .then((template) => {
          const pos = takePending(editor.view, pendingId);
          if (pos === null) return;
          const source = lang === 'ru' && template.contentRu ? template.contentRu : template.contentUz;
          if (template.isShared && sharedBlocks) {
            editor
              .chain()
              .focus()
              .insertContentAt(topLevelRange(editor, pos), {
                type: 'sharedBlock',
                attrs: { templateId: template.id, content: source.content },
              })
              .run();
          } else {
            insertNodes(editor, pos, source.content);
          }
        })
        .catch((error: unknown) => {
          takePending(editor.view, pendingId);
          if (!isAbortError(error)) message.error(errorMessage(error));
        })
        .finally(untrack);
    },
    [ctl, editor, lang, message, sharedBlocks],
  );

  const pickImages = useCallback(
    (at?: number) => {
      if (!editor) return;
      ctl.setImagesAt(at ?? editor.state.selection.from);
      fileInput.current?.click();
    },
    [ctl, editor],
  );

  const openDialog = useCallback(
    (next: DialogState) => {
      if (next.kind === 'template') setTemplateDialog({ id: next.templateId });
      else if (next.kind === 'saveTemplate') {
        if (!editor) return;
        const selected = fromEditorDoc({ type: 'doc', content: selectionOrDoc(editor) });
        // Shablon ichida umumiy blok bo'lmaydi — matni qoladi
        const doc = selected && { ...selected, content: flattenShared(selected.content) };
        setTemplateDialog({ id: null, draft: lang === 'ru' ? { contentRu: doc } : { contentUz: doc } });
      } else setDialog(next);
    },
    [editor, lang],
  );

  useLayoutEffect(() => {
    ctl.setActions({
      upload,
      pasteHtml,
      openDialog,
      pickImages,
      insertTemplate,
      openTemplates: () => setTemplatesOpen(true),
    });
  }, [ctl, upload, pasteHtml, openDialog, pickImages, insertTemplate]);

  /* ---------- Tashqi qiymat va hayot sikli ---------- */

  // Tashqaridan kelgan qiymat (forma tiklandi, qoralama tiklandi): muharrirga
  useEffect(() => {
    ctl.receive(value, (next) => editorContent(next as EditorValue | null, sharedBlocks));
  }, [ctl, editor, value, sharedBlocks]);

  useEffect(() => {
    if (editor && !editor.isDestroyed && editor.isEditable === disabled) editor.setEditable(!disabled, false);
  }, [editor, disabled]);

  // Xato holati, izoh va majburiylik (Form.Item) o'zgarsa — matn maydoni atributlari ham (ekran o'quvchi uchun)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const props = editor.options.editorProps;
    const attributes: Record<string, string> = {
      ...(props.attributes as Record<string, string>),
      'aria-invalid': invalid ? 'true' : 'false',
    };
    if (describedBy) attributes['aria-describedby'] = describedBy;
    else delete attributes['aria-describedby'];
    if (ariaRequired === true || ariaRequired === 'true') attributes['aria-required'] = 'true';
    else delete attributes['aria-required'];
    editor.setOptions({ editorProps: { ...props, attributes } });
  }, [editor, invalid, describedBy, ariaRequired]);

  // Yopilganda: oxirgi o'zgarish formaga, kutilayotgan yuklashlar bekor
  useEffect(() => () => ctl.dispose(), [ctl]);

  // Muharrir o'zi bajargan tugma (Ctrl+Shift+S — ustidan chizish, «/» menyusida Esc, Ctrl+K …) sahifaga chiqmasin:
  // mahsulot formasining Ctrl+S tinglovchisi saqlab yubormasin, oyna (shablon) Esc dan yopilmasin. ProseMirror
  // bajarganini faqat `preventDefault` bilan belgilaydi (u matn maydonining o'zida — bizdan oldin ishlaydi)
  const keepHandledKeys = useCallback((canvas: HTMLDivElement | null) => {
    if (!canvas) return;
    const stop = (event: KeyboardEvent) => {
      if (event.defaultPrevented) event.stopPropagation();
    };
    canvas.addEventListener('keydown', stop);
    return () => canvas.removeEventListener('keydown', stop);
  }, []);

  // Oyna yopildi (Bekor qilish, Esc, ×, saqlash) — klaviatura fokusi muharrirga yoki «Saytda koʻrish» ga qaytadi,
  // sahifa boshiga (`body`) tushib qolmaydi
  useEffect(() => {
    const target = focusAfterClose.current;
    if (!target || dialog || templateDialog || preview) return;
    focusAfterClose.current = null;
    if (target === 'preview') previewButton.current?.focus();
    else if (editor && !editor.isDestroyed) editor.commands.focus();
  });

  // Shablon tahrirlandi/o'chirildi (shu yoki boshqa oynada) — umumiy bloklar ham
  useEffect(
    () =>
      templatesStore.onEvent((event) => {
        if (!editor || editor.isDestroyed || !sharedBlocks) return;
        if (event.type === 'saved') {
          if (!event.template.isShared) return;
          const source =
            lang === 'ru' && event.template.contentRu ? event.template.contentRu : event.template.contentUz;
          syncSharedBlocks(editor, event.template.id, { content: source.content });
        } else {
          syncSharedBlocks(editor, event.id, { remove: event.content });
        }
      }),
    [editor, sharedBlocks, lang],
  );

  const loadTemplates = useCallback(() => templatesStore.load(), []);

  const ui = useMemo<EditorUi | null>(
    () =>
      editor ? { editor, lang, sharedBlocks, openDialog, upload, templates: templates.items, loadTemplates } : null,
    [editor, lang, sharedBlocks, openDialog, upload, templates.items, loadTemplates],
  );

  if (!editor || !ui) return null;

  const closeDialog = () => {
    focusAfterClose.current = 'editor';
    setDialog(null);
  };

  const copyOther = () => {
    if (!copyFrom) return;
    const other = copyFrom.get();
    const hasOther = isEditorDoc(other) ? docHasContent(other) : typeof other === 'string' && other.trim() !== '';
    if (!hasOther) {
      message.info(`${LANG_LABEL[copyFrom.lang]} matn boʻsh`);
      return;
    }
    const apply = () => {
      editor
        .chain()
        .focus()
        .setContent(withoutSharedText(editorContent(other, sharedBlocks)), { emitUpdate: true })
        .run();
      ctl.flush();
    };
    if (docHasContent(fromEditorDoc(editor.getJSON() as EditorNode))) {
      modal.confirm({
        title: `${LANG_LABEL[copyFrom.lang]} matndan nusxa olinsinmi?`,
        content: 'Bu tildagi joriy matn almashtiriladi. Fikringiz oʻzgarsa — «Bekor qilish» (Ctrl+Z).',
        okText: 'Nusxa olish',
        cancelText: 'Yoʻq',
        onOk: apply,
      });
    } else apply();
  };

  const statusInfo = statusText(status);
  const floating = keyboardInset > 0 && !disabled;
  const minHeight = Math.max(3, rows) * 24 + 40;
  // Sarlavha yoki qo'shimcha tugma bo'lmasa (masalan, forma maydonida) bosh qator bo'sh qolmasin —
  // ko'rinish almashtirgich asboblar panelining oxiriga o'tadi
  const headRow = Boolean(title || extra || (copyFrom && !disabled) || disabled);
  const viewToggle = (
    <div className="adm-re-view" role="group" aria-label="Oldindan koʻrish">
      <button
        type="button"
        className="adm-re-view__btn"
        aria-label="Kompyuter koʻrinishi"
        title="Kompyuterda qanday koʻrinadi"
        aria-pressed={canvas === 'desktop'}
        onClick={() => setCanvas('desktop')}
      >
        <DesktopIcon size={18} />
      </button>
      <button
        type="button"
        className="adm-re-view__btn"
        aria-label="Telefon koʻrinishi"
        title="Telefonda qanday koʻrinadi"
        aria-pressed={canvas === 'mobile'}
        onClick={() => setCanvas('mobile')}
      >
        <PhoneFrameIcon size={18} />
      </button>
    </div>
  );

  return (
    <EditorUiContext.Provider value={ui}>
      <div
        className={`adm-re${focused ? ' is-focused' : ''}${invalid ? ' is-invalid' : ''}${disabled ? ' is-disabled' : ''}`}
        data-variant={variant}
      >
        {headRow ? (
          <div className="adm-re-head">
            {title && <h2 className="adm-re-head__title">{title}</h2>}
            <div className="adm-re-head__tools">
              {extra}
              {copyFrom && !disabled && (
                <Button size="small" type="text" icon={<CopyIcon size={16} />} onClick={copyOther}>
                  {COPY_FROM[copyFrom.lang]}
                </Button>
              )}
              {viewToggle}
            </div>
          </div>
        ) : null}

        {!disabled && (
          <Toolbar
            editor={editor}
            openDialog={openDialog}
            pickImages={() => pickImages()}
            onTemplates={allowTemplates ? () => setTemplatesOpen(true) : undefined}
            floatingStyle={floating ? { bottom: keyboardInset } : undefined}
            end={headRow ? undefined : viewToggle}
          />
        )}

        <div className="adm-re-canvas" ref={keepHandledKeys} data-mode={canvas} style={{ minHeight }}>
          <EditorContent editor={editor} />
        </div>

        <div className="adm-re-foot">
          <span className="adm-re-foot__status">
            {/* Belgilar soni har to'xtashda o'zgaradi — ekran o'quvchi uni o'qib turmasin; faqat saqlash holati */}
            <span className="adm-re-foot__count">{formatCount(count)} belgi</span>
            <span className="adm-re-foot__live" aria-live="polite">
              {statusInfo && (
                <>
                  <span aria-hidden="true">{' · '}</span>
                  <span className={statusInfo.tone ? `is-${statusInfo.tone}` : undefined}>{statusInfo.text}</span>
                </>
              )}
            </span>
          </span>
          <span className="adm-re-foot__hint">
            «/» — blok qoʻshish · Word va Google Docs formati avtomatik tozalanadi
          </span>
          <Button
            size="small"
            type="link"
            className="adm-re-foot__preview"
            // Sahifada saytni ochadigan «Saytda koʻrish» ham bo'lishi mumkin (mahsulot formasi) — nomi aniq bo'lsin
            aria-label={`Saytda koʻrish — ${label}`}
            ref={previewButton}
            onClick={() => setPreview({ mode: canvas, doc: ctl.currentDoc() })}
          >
            Saytda koʻrish
          </Button>
        </div>

        <input
          ref={fileInput}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          hidden
          style={HIDDEN_INPUT}
          data-testid="rich-editor-image-input"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = '';
            if (files.length) upload({ files, kind: 'image', at: ctl.imagesAt ?? editor.state.selection.from });
          }}
        />
      </div>

      <SlashMenu store={slashStore} editorId={editorId} />

      <EditorDialogs editor={editor} dialog={dialog} onClose={closeDialog} upload={upload} />

      {allowTemplates && (
        <TemplatesDrawer
          open={templatesOpen}
          sharedBlocks={sharedBlocks}
          onClose={() => setTemplatesOpen(false)}
          onInsert={(template) => {
            setTemplatesOpen(false);
            insertTemplate(template.id, editor.state.selection.from);
          }}
          onCreate={() => {
            setTemplatesOpen(false);
            openDialog({ kind: 'saveTemplate' });
          }}
          onEdit={(templateId) => {
            setTemplatesOpen(false);
            setTemplateDialog({ id: templateId });
          }}
        />
      )}
      {templateDialog && (
        <TemplateDialog
          templateId={templateDialog.id}
          draft={templateDialog.draft}
          allowShared={sharedBlocks}
          onClose={() => {
            focusAfterClose.current = 'editor';
            setTemplateDialog(null);
          }}
        />
      )}
      {preview && (
        <PreviewDialog
          doc={preview.doc}
          lang={lang}
          variant={variant}
          mode={preview.mode}
          onModeChange={(mode) => setPreview({ ...preview, mode })}
          onClose={() => {
            focusAfterClose.current = 'preview';
            setPreview(null);
          }}
        />
      )}
    </EditorUiContext.Provider>
  );
}

function EditorDialogs({
  editor,
  dialog,
  onClose,
  upload,
}: {
  editor: Editor;
  dialog: DialogState | null;
  onClose(): void;
  upload(request: UploadRequest): void;
}) {
  switch (dialog?.kind) {
    case 'link':
      return <LinkDialog editor={editor} onClose={onClose} />;
    case 'video':
      return (
        <VideoDialog
          editor={editor}
          pos={dialog.pos}
          onClose={onClose}
          onUpload={(files, at, replace) => upload({ files, kind: 'video', at, replace })}
        />
      );
    case 'button':
      return <ButtonDialog editor={editor} pos={dialog.pos} onClose={onClose} />;
    case 'image':
      return <ImageDialog attrs={dialog.attrs} onSave={dialog.onSave} onClose={onClose} />;
    default:
      return null;
  }
}
