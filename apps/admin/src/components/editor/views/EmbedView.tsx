import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useEditorUi } from '../context';
import { EditIcon, SiteInstagramIcon, SitePlayIcon, TrashIcon } from '../icons';
import { instagramVideo, youtubeVideo } from '../links';
import { NodeButton, NodeToolbar } from './NodeToolbar';

const formatStart = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Video bloklari muharrirda: YouTube — muqova (pleyer yuklanmaydi), Instagram Reels — belgisi va havolasi,
 * o'z fayli — brauzer pleyeri. Tanlanganda — havolani almashtirish yoki o'chirish.
 */
export function EmbedView({ node, deleteNode, selected, editor, getPos }: NodeViewProps) {
  const ui = useEditorUi();
  const type = node.type.name;
  const src = node.attrs.src as string;
  const editable = editor.isEditable;
  const edit = () => {
    const pos = getPos();
    ui.openDialog({ kind: 'video', pos: typeof pos === 'number' ? pos : undefined });
  };

  let body;
  if (type === 'youtube') {
    const video = youtubeVideo(src);
    const start = node.attrs.start as number;
    body = (
      <span className="adm-re-embed__frame">
        {video && <img src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`} alt="" draggable={false} />}
        <span className="adm-re-embed__play" aria-hidden="true">
          <SitePlayIcon size={26} />
        </span>
        <span className="adm-re-embed__label">YouTube{start ? ` · ${formatStart(start)} dan` : ''}</span>
      </span>
    );
  } else if (type === 'instagram') {
    const video = instagramVideo(src);
    body = (
      <span className="adm-re-embed__frame adm-re-embed__frame--ig">
        <span className="adm-re-embed__ig">
          <SiteInstagramIcon size={22} />
          Instagram Reels
        </span>
        <span className="adm-re-embed__play" aria-hidden="true">
          <SitePlayIcon size={26} />
        </span>
        <span className="adm-re-embed__label">{video?.code ?? src}</span>
      </span>
    );
  } else {
    body = (
      <span className="adm-re-embed__frame">
        {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- yuklangan video, subtitr sxemada yo'q */}
        <video src={src} poster={(node.attrs.poster as string | null) ?? undefined} controls preload="metadata" />
      </span>
    );
  }

  const label = type === 'youtube' ? 'YouTube video' : type === 'instagram' ? 'Instagram Reels' : 'Video fayl';
  return (
    <NodeViewWrapper
      className={`adm-re-embed adm-re-embed--${type}${selected ? ' is-selected' : ''}`}
      data-drag-handle
      aria-label={label}
    >
      {selected && editable && (
        <NodeToolbar label={label}>
          <NodeButton label="Videoni almashtirish" text="Almashtirish" onClick={edit}>
            <EditIcon size={16} />
          </NodeButton>
          <NodeButton label="Videoni oʻchirish" danger onClick={deleteNode}>
            <TrashIcon size={16} />
          </NodeButton>
        </NodeToolbar>
      )}
      {body}
    </NodeViewWrapper>
  );
}
