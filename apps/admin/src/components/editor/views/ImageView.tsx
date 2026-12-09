import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useEditorUi } from '../context';
import type { ImageAttrs } from '../convert';
import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon, EditIcon, TrashIcon } from '../icons';
import { NodeButton, NodeSep, NodeToolbar } from './NodeToolbar';

const SIZES = [25, 50, 75, 100] as const;

/** «50%» → 50; px yoki bo'sh — null */
export function percentOf(width: ImageAttrs['width']): number | null {
  if (typeof width !== 'string' || !width.endsWith('%')) return null;
  const value = Number.parseFloat(width);
  return Number.isFinite(value) && value > 0 && value <= 100 ? value : null;
}

const pxOf = (width: ImageAttrs['width']): number | null => {
  if (typeof width === 'number') return width;
  if (typeof width === 'string' && !width.endsWith('%')) {
    const value = Number.parseFloat(width);
    return Number.isFinite(value) ? value : null;
  }
  return null;
};

/**
 * Matn ichidagi rasm: tanlanganda — joylashuv (chap/markaz/o'ng), o'lcham (25–100% yoki asl), alt-matn va izoh.
 * O'ng pastki burchakni sudrab ham kattalashtiriladi (ustun eniga nisbatan foiz — telefonda ham shu nisbat).
 */
export function ImageView({ node, updateAttributes, deleteNode, selected, editor }: NodeViewProps) {
  const ui = useEditorUi();
  const attrs = node.attrs as ImageAttrs;
  const figure = useRef<HTMLElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [dragPercent, setDragPercent] = useState<number | null>(null);
  const percent = dragPercent ?? percentOf(attrs.width);
  const width = percent === null ? pxOf(attrs.width) : null;
  const editable = editor.isEditable;

  const setSize = (value: number | 'natural') => {
    if (value === 'natural') {
      const natural = img.current;
      updateAttributes(
        natural?.naturalWidth
          ? { width: natural.naturalWidth, height: natural.naturalHeight }
          : { width: null, height: null },
      );
    } else {
      updateAttributes({ width: `${value}%`, height: null });
    }
  };

  const startResize = (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const box = figure.current;
    const column = box?.parentElement?.getBoundingClientRect().width;
    if (!box || !column) return;
    const startX = event.clientX;
    const startWidth = box.getBoundingClientRect().width;
    const direction = attrs.align === 'right' ? -1 : 1;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    let latest: number | null = null;
    const move = (moveEvent: PointerEvent) => {
      const next = startWidth + (moveEvent.clientX - startX) * direction;
      latest = Math.min(100, Math.max(10, Math.round(((next / column) * 100) / 5) * 5));
      setDragPercent(latest);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      if (latest !== null) updateAttributes({ width: `${latest}%`, height: null });
      setDragPercent(null);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  return (
    <NodeViewWrapper
      as="figure"
      ref={figure}
      className={`adm-re-figure${selected ? ' is-selected' : ''}`}
      data-align={attrs.align ?? undefined}
      style={percent !== null ? { width: `${percent}%` } : undefined}
      data-drag-handle
    >
      {selected && editable && (
        <NodeToolbar label="Rasm">
          <NodeButton
            label="Chapda"
            pressed={attrs.align === 'left'}
            onClick={() => updateAttributes({ align: 'left' })}
          >
            <AlignLeftIcon />
          </NodeButton>
          <NodeButton
            label="Markazda"
            pressed={attrs.align === 'center'}
            onClick={() => updateAttributes({ align: 'center' })}
          >
            <AlignCenterIcon />
          </NodeButton>
          <NodeButton
            label="Oʻngda"
            pressed={attrs.align === 'right'}
            onClick={() => updateAttributes({ align: 'right' })}
          >
            <AlignRightIcon />
          </NodeButton>
          <NodeSep />
          {SIZES.map((size) => (
            <NodeButton
              key={size}
              label={`Kenglik ${size}%`}
              text={`${size}%`}
              pressed={percent === size}
              onClick={() => setSize(size)}
            />
          ))}
          <NodeButton label="Asl oʻlcham" text="Asl" pressed={percent === null} onClick={() => setSize('natural')} />
          <NodeSep />
          <NodeButton
            label="Alt-matn va izoh"
            text="Alt, izoh"
            onClick={() => ui.openDialog({ kind: 'image', attrs, onSave: (next) => updateAttributes(next) })}
          >
            <EditIcon size={16} />
          </NodeButton>
          <NodeButton label="Rasmni oʻchirish" danger onClick={deleteNode}>
            <TrashIcon size={16} />
          </NodeButton>
        </NodeToolbar>
      )}
      <span className="adm-re-figure__media">
        <img
          ref={img}
          src={attrs.src}
          alt={attrs.alt ?? ''}
          title={attrs.title ?? undefined}
          draggable={false}
          style={width !== null ? { width } : undefined}
          className={percent !== null ? 'is-fluid' : undefined}
        />
        {selected && editable && (
          <span
            className="adm-re-figure__resize"
            role="presentation"
            title="Sudrab oʻlchamini oʻzgartiring"
            onPointerDown={startResize}
          />
        )}
      </span>
      {attrs.caption ? <figcaption>{attrs.caption}</figcaption> : null}
      {!attrs.alt && selected && editable ? (
        <span className="adm-re-figure__hint" contentEditable={false}>
          Alt-matn yoʻq — saytda mahsulot nomi ishlatiladi
        </span>
      ) : null}
    </NodeViewWrapper>
  );
}
