import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Dropdown } from 'antd';
import type { CalloutVariant } from '../extensions/nodes';
import { ChevronIcon, SiteAlertIcon, SiteInfoIcon } from '../icons';

export const CALLOUT_LABEL: Record<CalloutVariant, string> = {
  info: 'Kulrang',
  success: 'Yashil',
  warning: 'Sariq',
  danger: 'Qizil',
};

/** Rangli eslatma («Oldindan to'lov — 50%»): ichida istalgan matn; rangi tepadagi belgidan o'zgaradi */
export function CalloutView({ node, updateAttributes, editor, getPos }: NodeViewProps) {
  const variant = (node.attrs.variant as CalloutVariant) ?? 'info';
  const Icon = variant === 'warning' || variant === 'danger' ? SiteAlertIcon : SiteInfoIcon;
  const unwrap = () => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        tr.replaceWith(pos, pos + node.nodeSize, node.content);
        return true;
      })
      .run();
  };
  return (
    <NodeViewWrapper className={`adm-re-callout adm-re-callout--${variant}`}>
      <span className="adm-re-callout__icon" contentEditable={false}>
        <Icon size={20} />
      </span>
      <NodeViewContent className="adm-re-callout__body" />
      {editor.isEditable && (
        <Dropdown
          trigger={['click']}
          menu={{
            selectedKeys: [variant],
            items: [
              ...(Object.keys(CALLOUT_LABEL) as CalloutVariant[]).map((key) => ({
                key,
                label: (
                  <span className="adm-re-callout-option">
                    <span className={`adm-re-swatch adm-re-callout--${key}`} aria-hidden="true" />
                    {CALLOUT_LABEL[key]}
                  </span>
                ),
              })),
              { type: 'divider' as const },
              { key: 'unwrap', label: 'Eslatmani olib tashlash (matn qoladi)' },
            ],
            onClick: ({ key }) => (key === 'unwrap' ? unwrap() : updateAttributes({ variant: key })),
          }}
        >
          <button
            type="button"
            className="adm-re-callout__chip"
            contentEditable={false}
            aria-label={`Eslatma rangi: ${CALLOUT_LABEL[variant]}`}
            onMouseDown={(event) => event.preventDefault()}
          >
            Eslatma · {CALLOUT_LABEL[variant]} <ChevronIcon size={12} />
          </button>
        </Dropdown>
      )}
    </NodeViewWrapper>
  );
}
