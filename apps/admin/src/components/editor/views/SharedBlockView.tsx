import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useEffect, useState } from 'react';
import { ApiError, isAbortError } from '@/api/client';
import { useEditorUi } from '../context';
import { toEditorNode } from '../convert';
import type { EditorNode } from '../doc';
import { templatesApi } from '../editor-api';
import { CopyIcon, EditIcon, TemplatesIcon, TrashIcon } from '../icons';
import { SiteRichText } from '../preview/SiteRichText';
import { NodeButton, NodeToolbar } from './NodeToolbar';

/**
 * Umumiy blok (masalan, «To'lov va yetkazish»): matni shablonda yashaydi, mahsulotda o'zgarmaydi. Shablon
 * o'zgarsa — u qo'yilgan hamma mahsulotda yangilanadi (API, bitta tranzaksiyada). Bu yerda: ko'rinishi, shablonni
 * tahrirlash, «oddiy matnga aylantirish» (shu mahsulotda ajratib olib tahrirlash) va olib tashlash.
 */
export function SharedBlockView({ node, deleteNode, selected, editor, getPos }: NodeViewProps) {
  const ui = useEditorUi();
  const templateId = node.attrs.templateId as number | null;
  const content = (node.attrs.content as EditorNode[] | null) ?? [];
  const template = ui.templates?.find((item) => item.id === templateId);
  const editable = editor.isEditable;
  const { loadTemplates, lang } = ui;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  // Nusxalab qo'yilgan blok (matni HTML'da yo'q) — shablondan olinadi
  useEffect(() => {
    if (content.length || !templateId) return;
    const controller = new AbortController();
    templatesApi
      .get(templateId, controller.signal)
      .then((full) => {
        const source = lang === 'ru' && full.contentRu ? full.contentRu : full.contentUz;
        const pos = getPos();
        if (typeof pos !== 'number' || editor.isDestroyed) return;
        const current = editor.state.doc.nodeAt(pos);
        if (current?.type.name !== 'sharedBlock') return;
        // Ko'rinish uchun to'ldirish — admin amali emas: tarixga yozilmaydi, forma «o'zgardi» bo'lmaydi
        editor.view.dispatch(
          editor.state.tr
            .setNodeMarkup(pos, undefined, { ...current.attrs, content: source.content })
            .setMeta('addToHistory', false)
            .setMeta('preventUpdate', true),
        );
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        // Shablon o'chirilgan — blok ham; aloqa xatosi — blok qoladi (saqlashda API shablon matnini o'zi qo'yadi)
        if (error instanceof ApiError && error.status === 404) deleteNode();
        else setFailed(true);
      });
    return () => controller.abort();
  }, [content.length, templateId, lang, editor, getPos, deleteNode]);

  const detach = () => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    editor
      .chain()
      .focus()
      .insertContentAt({ from: pos, to: pos + node.nodeSize }, content.map(toEditorNode))
      .run();
  };

  return (
    <NodeViewWrapper className={`adm-re-shared${selected ? ' is-selected' : ''}`} data-drag-handle>
      <div className="adm-re-shared__head" contentEditable={false}>
        <TemplatesIcon size={16} />
        <span className="adm-re-shared__title">
          Umumiy blok: <strong>{template?.name ?? `#${templateId ?? '—'}`}</strong>
        </span>
        {template?.usageCount ? (
          <span className="adm-re-shared__usage">{template.usageCount} ta mahsulotda</span>
        ) : null}
      </div>
      {selected && editable && (
        <NodeToolbar label="Umumiy blok">
          <NodeButton
            label="Shablonni tahrirlash — hamma mahsulotda oʻzgaradi"
            text="Tahrirlash"
            onClick={() => ui.openDialog({ kind: 'template', templateId })}
          >
            <EditIcon size={16} />
          </NodeButton>
          <NodeButton label="Faqat shu mahsulotda oddiy matnga aylantirish" text="Ajratish" onClick={detach}>
            <CopyIcon size={16} />
          </NodeButton>
          <NodeButton label="Umumiy blokni olib tashlash" danger onClick={deleteNode}>
            <TrashIcon size={16} />
          </NodeButton>
        </NodeToolbar>
      )}
      <div className="adm-re-shared__body">
        {content.length ? (
          <SiteRichText doc={{ type: 'doc', content }} lang={lang} mode="desktop" variant="product" bare />
        ) : (
          <span className="adm-re-muted">{failed ? 'Shablon matni yuklanmadi' : 'Yuklanmoqda…'}</span>
        )}
      </div>
    </NodeViewWrapper>
  );
}
