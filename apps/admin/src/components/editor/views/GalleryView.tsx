import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useRef, useState } from 'react';
import { HIDDEN_INPUT, useEditorUi } from '../context';
import { imageAttrs, type ImageAttrs } from '../convert';
import { EDITOR_LIMITS } from '../doc';
import { ArrowLeftIcon, ArrowRightIcon, EditIcon, PlusIcon, TrashIcon } from '../icons';
import { NodeButton, NodeToolbar } from './NodeToolbar';

/**
 * 2–4 rasmli galereya. Saytdagidek: 2 va 4 — ikki ustun (mahsulotda desktopda 4 tasi bir qatorda), 3 — uch ustun.
 * Har rasmda: o'rnini almashtirish, alt-matn va izoh, olib tashlash. Bitta qolsa — oddiy rasmga aylanadi (API ham
 * shunday qiladi), bo'sh galereya qolmaydi.
 */
export function GalleryView({ node, updateAttributes, deleteNode, selected, editor, getPos }: NodeViewProps) {
  const ui = useEditorUi();
  const images = node.attrs.images as ImageAttrs[];
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null | false>(false);
  const editable = editor.isEditable;

  /** Hozirgi (eng so'nggi) rasm ro'yxati — yuklash tugaguncha galereya o'zgargan bo'lishi mumkin */
  const current = (): ImageAttrs[] | null => {
    const pos = getPos();
    const live = typeof pos === 'number' ? editor.state.doc.nodeAt(pos) : null;
    return live?.type.name === 'gallery' ? (live.attrs.images as ImageAttrs[]) : null;
  };

  const setImages = (next: ImageAttrs[]) => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    if (next.length === 0) {
      deleteNode();
      return;
    }
    if (next.length === 1) {
      editor
        .chain()
        .insertContentAt({ from: pos, to: pos + node.nodeSize }, { type: 'image', attrs: next[0] })
        .run();
      return;
    }
    updateAttributes({ images: next.slice(0, EDITOR_LIMITS.galleryMax) });
  };

  const move = (index: number, delta: number) => {
    // Chetdagi rasm chetdan tashqariga surilmaydi (aks holda splice(-1) uni oxiriga yaqin joyga qo'yardi)
    if (index + delta < 0 || index + delta >= images.length) return;
    const next = [...images];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(index + delta, 0, item);
    setImages(next);
  };

  const addFiles = (files: File[]) => {
    const room = EDITOR_LIMITS.galleryMax - images.length;
    if (room <= 0 || !files.length) return;
    setProgress(null);
    ui.upload({
      files: files.slice(0, room),
      kind: 'image',
      onProgress: (fraction) => setProgress(fraction),
      onDone: (media) => {
        setProgress(false);
        const live = current();
        if (!live) return;
        const added = media.map((item) =>
          imageAttrs({ src: item.url, mediaId: item.id, width: item.width, height: item.height }),
        );
        setImages([...live, ...added]);
      },
      onFail: () => setProgress(false),
    });
  };

  const columns = images.length === 3 ? 3 : 2;

  return (
    <NodeViewWrapper className={`adm-re-gallery${selected ? ' is-selected' : ''}`} data-drag-handle>
      {selected && editable && (
        <NodeToolbar label="Galereya">
          {images.length < EDITOR_LIMITS.galleryMax && (
            <NodeButton label="Rasm qoʻshish" text="Rasm" onClick={() => input.current?.click()}>
              <PlusIcon size={16} />
            </NodeButton>
          )}
          <NodeButton label="Galereyani oʻchirish" danger onClick={deleteNode}>
            <TrashIcon size={16} />
          </NodeButton>
        </NodeToolbar>
      )}
      <div className={`adm-re-gallery__grid adm-re-gallery__grid--${columns}`}>
        {images.map((image, index) => (
          <figure key={`${image.src}-${index}`} className="adm-re-gallery__item">
            <img src={image.src} alt={image.alt ?? ''} draggable={false} />
            {editable && (
              <span
                className="adm-re-gallery__tools"
                role="presentation"
                contentEditable={false}
                onMouseDown={(e) => e.preventDefault()}
              >
                <NodeButton label="Chapga surish" onClick={() => move(index, -1)}>
                  <ArrowLeftIcon size={16} />
                </NodeButton>
                <NodeButton label="Oʻngga surish" onClick={() => move(index, 1)}>
                  <ArrowRightIcon size={16} />
                </NodeButton>
                <NodeButton
                  label={`${index + 1}-rasm: alt-matn va izoh`}
                  onClick={() =>
                    ui.openDialog({
                      kind: 'image',
                      attrs: image,
                      onSave: (next) => {
                        const live = current();
                        if (live) setImages(live.map((item, at) => (at === index ? next : item)));
                      },
                    })
                  }
                >
                  <EditIcon size={16} />
                </NodeButton>
                <NodeButton
                  label={`${index + 1}-rasmni olib tashlash`}
                  danger
                  onClick={() => setImages(images.filter((_, at) => at !== index))}
                >
                  <TrashIcon size={16} />
                </NodeButton>
              </span>
            )}
            {image.caption ? <figcaption>{image.caption}</figcaption> : null}
          </figure>
        ))}
      </div>
      {editable && images.length < EDITOR_LIMITS.galleryMax && (selected || progress !== false) && (
        <button
          type="button"
          className="adm-re-gallery__add"
          contentEditable={false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => input.current?.click()}
          disabled={progress !== false}
        >
          <PlusIcon size={20} />
          {progress === false
            ? 'Rasm qoʻshish'
            : `Yuklanmoqda…${progress === null ? '' : ` ${Math.round(progress * 100)}%`}`}
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,image/svg+xml"
        multiple
        hidden
        style={HIDDEN_INPUT}
        onChange={(event) => {
          addFiles([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
    </NodeViewWrapper>
  );
}
