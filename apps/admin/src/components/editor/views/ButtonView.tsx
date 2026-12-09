import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useEditorUi } from '../context';
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  EditIcon,
  SitePhoneIcon,
  SiteTelegramIcon,
  SiteWhatsappIcon,
  TrashIcon,
} from '../icons';
import { BUTTON_DEFAULT_TEXT, type ButtonKind } from '../links';
import { NodeButton, NodeSep, NodeToolbar } from './NodeToolbar';

const KIND_ICON = {
  telegram: SiteTelegramIcon,
  phone: SitePhoneIcon,
  whatsapp: SiteWhatsappIcon,
  link: null,
} as const;

/** Tugma (Telegram, qo'ng'iroq, WhatsApp, havola) — saytdagi ko'rinishda; ikki marta bosilsa — tahrirlash */
export function ButtonView({ node, updateAttributes, deleteNode, selected, editor, getPos }: NodeViewProps) {
  const ui = useEditorUi();
  const kind = node.attrs.kind as ButtonKind;
  const align = node.attrs.align as string | null;
  const Icon = KIND_ICON[kind] ?? null;
  const editable = editor.isEditable;
  const edit = () => {
    const pos = getPos();
    ui.openDialog({ kind: 'button', pos: typeof pos === 'number' ? pos : undefined });
  };
  return (
    <NodeViewWrapper
      className={`adm-re-button${selected ? ' is-selected' : ''}`}
      data-align={align ?? undefined}
      data-drag-handle
      onDoubleClick={editable ? edit : undefined}
    >
      {selected && editable && (
        <NodeToolbar label="Tugma">
          <NodeButton label="Tugmani tahrirlash" text="Tahrirlash" onClick={edit}>
            <EditIcon size={16} />
          </NodeButton>
          <NodeSep />
          <NodeButton
            label="Chapda"
            pressed={!align || align === 'left'}
            onClick={() => updateAttributes({ align: 'left' })}
          >
            <AlignLeftIcon />
          </NodeButton>
          <NodeButton
            label="Markazda"
            pressed={align === 'center'}
            onClick={() => updateAttributes({ align: 'center' })}
          >
            <AlignCenterIcon />
          </NodeButton>
          <NodeButton label="Oʻngda" pressed={align === 'right'} onClick={() => updateAttributes({ align: 'right' })}>
            <AlignRightIcon />
          </NodeButton>
          <NodeSep />
          <NodeButton label="Tugmani oʻchirish" danger onClick={deleteNode}>
            <TrashIcon size={16} />
          </NodeButton>
        </NodeToolbar>
      )}
      <span className="adm-re-button__pill" title={node.attrs.href as string}>
        {Icon && <Icon size={18} />}
        <span>{(node.attrs.text as string) || BUTTON_DEFAULT_TEXT[kind] || BUTTON_DEFAULT_TEXT.link}</span>
      </span>
    </NodeViewWrapper>
  );
}
