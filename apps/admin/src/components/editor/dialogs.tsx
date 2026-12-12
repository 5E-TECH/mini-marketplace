import type { Editor } from '@tiptap/core';
import { Button, Form, Input, Modal, Segmented } from 'antd';
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { HIDDEN_INPUT } from './context';
import type { ImageAttrs } from './convert';
import type { EditorNode } from './doc';
import { MEDIA_LIMITS } from './editor-api';
import {
  BUTTON_DEFAULT_TEXT,
  buttonHref,
  buttonInputValue,
  cleanText,
  instagramVideo,
  normalizeLinkInput,
  youtubeVideo,
  type ButtonKind,
} from './links';
import { insertBlockAt } from './operations';

/*
 * Muharrir oynalari: havola, video, tugma, rasm tavsifi. Har biri noto'g'ri qiymatni saqlashdan oldin maydon ostida
 * aytadi (TC6: «noto'g'ri havola → xabar»).
 */

const shortText = (value: string) => cleanText(value).trim().slice(0, 500) || null;

interface DialogFrameProps {
  title: string;
  okText?: string;
  onClose(): void;
  onSubmit(): void;
  children: ReactNode;
  footerExtra?: ReactNode;
}

function DialogFrame({ title, okText = 'Saqlash', onClose, onSubmit, children, footerExtra }: DialogFrameProps) {
  const formId = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Oyna portalda, lekin React hodisasi ota formaga (mahsulot formasi) ko'tariladi — u saqlanib ketmasin
    event.stopPropagation();
    onSubmit();
  };
  return (
    <Modal
      open
      title={title}
      onCancel={onClose}
      destroyOnHidden
      width={480}
      footer={
        <div className="adm-re-dialog__footer">
          {footerExtra}
          <span className="adm-re-dialog__spacer" />
          <Button onClick={onClose}>Bekor qilish</Button>
          <Button type="primary" htmlType="submit" form={formId}>
            {okText}
          </Button>
        </div>
      }
    >
      <Form component="div" layout="vertical" className="adm-re-dialog">
        <form id={formId} onSubmit={submit} noValidate>
          {children}
        </form>
      </Form>
    </Modal>
  );
}

/* ---------- Havola ---------- */

export function LinkDialog({ editor, onClose }: { editor: Editor; onClose(): void }) {
  const [initial] = useState(() => {
    const { from, to, empty } = editor.state.selection;
    const href = (editor.getAttributes('link').href as string | undefined) ?? '';
    return { href, empty, inLink: Boolean(href), text: editor.state.doc.textBetween(from, to, ' ') };
  });
  const [address, setAddress] = useState(initial.href);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const needsText = initial.empty && !initial.inLink;

  const save = () => {
    const href = normalizeLinkInput(address);
    if (!href) {
      setError('Manzil notoʻgʻri. Masalan: https://tarvuz.uz/katalog, /sahifa, +998 90 123 45 67 yoki email');
      return;
    }
    if (needsText) {
      const label = cleanText(text).trim() || address.trim();
      editor
        .chain()
        .focus()
        .insertContent({ type: 'text', text: label, marks: [{ type: 'link', attrs: { href } }] })
        .run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    onClose();
  };

  const remove = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onClose();
  };

  return (
    <DialogFrame
      title={initial.inLink ? 'Havolani tahrirlash' : 'Havola qoʻshish'}
      onClose={onClose}
      onSubmit={save}
      footerExtra={
        initial.inLink ? (
          <Button danger onClick={remove}>
            Havolani olib tashlash
          </Button>
        ) : null
      }
    >
      {needsText && (
        <Form.Item label="Matn" htmlFor="adm-re-link-text">
          <Input
            id="adm-re-link-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Katalogga oʻtish"
            maxLength={200}
          />
        </Form.Item>
      )}
      <Form.Item
        label="Manzil"
        htmlFor="adm-re-link-href"
        validateStatus={error ? 'error' : undefined}
        help={error ?? 'Sayt manzili, sayt ichidagi /yoʻl, telefon raqami yoki email'}
      >
        <Input
          id="adm-re-link-href"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- oyna shu maydonni toʻldirish uchun ochiladi
          autoFocus
          value={address}
          inputMode="url"
          onChange={(event) => {
            setAddress(event.target.value);
            setError(null);
          }}
          placeholder="https://"
          maxLength={2000}
        />
      </Form.Item>
    </DialogFrame>
  );
}

/* ---------- Video ---------- */

/** «1:30», «90», «1:02:03» → soniya */
export function parseStart(value: string): number | null {
  const text = value.trim();
  if (!text) return 0;
  if (!/^\d{1,5}(:\d{1,2}){0,2}$/.test(text)) return null;
  const seconds = text
    .split(':')
    .map(Number)
    .reduce((sum, part) => sum * 60 + part, 0);
  return seconds <= 86_400 ? seconds : null;
}

export const formatStart = (seconds: number) =>
  seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '';

interface VideoDialogProps {
  editor: Editor;
  /** Almashtirilayotgan video tugunining joyi */
  pos?: number;
  onClose(): void;
  /** `replace` — `at` dagi video yuklash tugagach almashtiriladi */
  onUpload(files: File[], at: number, replace: boolean): void;
}

export function VideoDialog({ editor, pos, onClose, onUpload }: VideoDialogProps) {
  const [initial] = useState(() => {
    const node = pos !== undefined ? editor.state.doc.nodeAt(pos) : null;
    if (node?.type.name === 'youtube') {
      return { tab: 'link', url: node.attrs.src as string, start: formatStart(node.attrs.start as number) };
    }
    if (node?.type.name === 'instagram') return { tab: 'link', url: node.attrs.src as string, start: '' };
    if (node?.type.name === 'video') return { tab: 'file', url: '', start: '' };
    return { tab: 'link', url: '', start: '' };
  });
  const [tab, setTab] = useState(initial.tab);
  const [url, setUrl] = useState(initial.url);
  const [start, setStart] = useState(initial.start);
  const [error, setError] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const youtube = youtubeVideo(url.trim());

  const place = (node: EditorNode) => {
    const current = pos !== undefined ? editor.state.doc.nodeAt(pos) : null;
    if (current && pos !== undefined) {
      editor
        .chain()
        .focus()
        .insertContentAt({ from: pos, to: pos + current.nodeSize }, node)
        .run();
    } else {
      insertBlockAt(editor, editor.state.selection.from, node);
    }
  };

  const save = () => {
    if (tab === 'file') {
      fileRef.current?.click();
      return;
    }
    const value = url.trim();
    const instagram = youtube ? null : instagramVideo(value);
    if (!youtube && !instagram) {
      setError(
        value
          ? 'Bu YouTube yoki Instagram Reels havolasi emas. Masalan: https://youtu.be/…, https://www.instagram.com/reel/…'
          : 'Video havolasini kiriting',
      );
      return;
    }
    if (youtube) {
      const seconds = start.trim() ? parseStart(start) : (youtube.start ?? 0);
      if (seconds === null) {
        setStartError('Vaqt notoʻgʻri. Masalan: 1:30');
        return;
      }
      place({ type: 'youtube', attrs: { src: youtube.src, start: seconds } });
    } else if (instagram) {
      place({ type: 'instagram', attrs: { src: instagram.src } });
    }
    onClose();
  };

  const pickFile = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    // Eski video hozir o'chirilmaydi: fayl tekshiruvdan o'tmasa yoki yuklanmasa, joyida qoladi
    const replacing = pos !== undefined && editor.state.doc.nodeAt(pos) !== null;
    onUpload([file], replacing ? pos : editor.state.selection.from, replacing);
    onClose();
  };

  return (
    <DialogFrame
      title={pos !== undefined ? 'Videoni almashtirish' : 'Video qoʻshish'}
      okText={tab === 'file' ? 'Fayl tanlash' : 'Saqlash'}
      onClose={onClose}
      onSubmit={save}
    >
      <Segmented
        block
        className="adm-re-dialog__tabs"
        value={tab}
        onChange={(value) => setTab(String(value))}
        options={[
          { value: 'link', label: 'YouTube yoki Reels' },
          { value: 'file', label: 'Video fayl' },
        ]}
      />
      {tab === 'link' ? (
        <>
          <Form.Item
            label="Havola"
            htmlFor="adm-re-video-url"
            validateStatus={error ? 'error' : undefined}
            help={error ?? 'YouTube (youtu.be, youtube.com/watch, /shorts) yoki Instagram Reels havolasi'}
          >
            <Input
              id="adm-re-video-url"
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- oyna shu maydonni toʻldirish uchun ochiladi
              autoFocus
              value={url}
              inputMode="url"
              onChange={(event) => {
                setUrl(event.target.value);
                setError(null);
              }}
              placeholder="https://youtu.be/…"
            />
          </Form.Item>
          {youtube && (
            <Form.Item
              label="Qaysi joydan boshlansin"
              htmlFor="adm-re-video-start"
              validateStatus={startError ? 'error' : undefined}
              help={startError ?? 'Daqiqa:soniya. Boʻsh — boshidan'}
            >
              <Input
                id="adm-re-video-start"
                value={start}
                onChange={(event) => {
                  setStart(event.target.value);
                  setStartError(null);
                }}
                placeholder={formatStart(youtube.start ?? 0) || '0:00'}
                inputMode="numeric"
                style={{ maxWidth: 160 }}
              />
            </Form.Item>
          )}
        </>
      ) : (
        <p className="adm-re-dialog__hint">
          MP4 yoki WebM, {Math.round(MEDIA_LIMITS.videoBytes / 1024 / 1024)} MB gacha. Yuklanayotganda yozishda davom
          etishingiz mumkin.
        </p>
      )}
      <input
        ref={fileRef}
        type="file"
        hidden
        style={HIDDEN_INPUT}
        accept="video/mp4,video/webm"
        onChange={(event) => pickFile(event.target.files)}
      />
    </DialogFrame>
  );
}

/* ---------- Tugma ---------- */

const KIND_OPTIONS: Array<{ value: ButtonKind; label: string }> = [
  { value: 'telegram', label: 'Telegram' },
  { value: 'phone', label: 'Qoʻngʻiroq' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'link', label: 'Havola' },
];

const VALUE_FIELD: Record<ButtonKind, { label: string; placeholder: string; error: string; inputMode: 'url' | 'tel' }> =
  {
    telegram: {
      label: 'Telegram foydalanuvchi nomi yoki havolasi',
      placeholder: '@tarvuz_market',
      error: 'Telegram: @foydalanuvchi yoki t.me/… havolasi',
      inputMode: 'url',
    },
    phone: {
      label: 'Telefon raqami',
      placeholder: '+998 90 123 45 67',
      error: 'Telefon raqami notoʻgʻri. Masalan: +998 90 123 45 67',
      inputMode: 'tel',
    },
    whatsapp: {
      label: 'WhatsApp raqami yoki wa.me havolasi',
      placeholder: '+998 90 123 45 67',
      error: 'WhatsApp: +998 90 123 45 67 yoki wa.me/… havolasi',
      inputMode: 'tel',
    },
    link: {
      label: 'Havola',
      placeholder: 'https://… yoki /katalog',
      error: 'Havola https:// bilan yoki sayt ichidagi /yoʻl boʻlishi kerak',
      inputMode: 'url',
    },
  };

type ButtonAlign = 'left' | 'center' | 'right';

export function ButtonDialog({ editor, pos, onClose }: { editor: Editor; pos?: number; onClose(): void }) {
  const [initial] = useState(() => {
    const node = pos !== undefined ? editor.state.doc.nodeAt(pos) : null;
    if (node?.type.name !== 'button') return null;
    const kind = node.attrs.kind as ButtonKind;
    return {
      kind,
      text: node.attrs.text as string,
      value: buttonInputValue(kind, (node.attrs.href as string | null) ?? ''),
      align: (node.attrs.align as ButtonAlign | null) ?? 'left',
    };
  });
  const [kind, setKind] = useState<ButtonKind>(initial?.kind ?? 'telegram');
  const [value, setValue] = useState(initial?.value ?? '');
  const [text, setText] = useState(initial?.text ?? '');
  const [align, setAlign] = useState<ButtonAlign>(initial?.align ?? 'left');
  const [error, setError] = useState<string | null>(null);
  const field = VALUE_FIELD[kind];
  // Matn tur bo'yicha standart bo'lsa — tur o'zgarganda yangisiga almashadi
  const isDefaultText = !text.trim() || Object.values(BUTTON_DEFAULT_TEXT).includes(text.trim());

  const save = () => {
    const href = buttonHref(kind, value);
    if (!href) {
      setError(value.trim() ? field.error : `${field.label}ni kiriting`);
      return;
    }
    const attrs = {
      kind,
      text: cleanText(text).trim().slice(0, 80) || BUTTON_DEFAULT_TEXT[kind],
      href,
      align: align === 'left' ? null : align,
    };
    const current = pos !== undefined ? editor.state.doc.nodeAt(pos) : null;
    if (current?.type.name === 'button' && pos !== undefined) {
      editor
        .chain()
        .focus()
        .command(({ tr }) => {
          tr.setNodeMarkup(pos, undefined, attrs);
          return true;
        })
        .run();
    } else {
      insertBlockAt(editor, editor.state.selection.from, { type: 'button', attrs });
    }
    onClose();
  };

  return (
    <DialogFrame title={initial ? 'Tugmani tahrirlash' : 'Tugma qoʻshish'} onClose={onClose} onSubmit={save}>
      <Segmented
        block
        className="adm-re-dialog__tabs"
        value={kind}
        onChange={(next) => {
          const nextKind = next as ButtonKind;
          setKind(nextKind);
          setError(null);
          if (isDefaultText) setText('');
        }}
        options={KIND_OPTIONS}
      />
      <Form.Item
        label={field.label}
        htmlFor="adm-re-button-href"
        validateStatus={error ? 'error' : undefined}
        help={error ?? undefined}
      >
        <Input
          id="adm-re-button-href"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- oyna shu maydonni toʻldirish uchun ochiladi
          autoFocus
          value={value}
          inputMode={field.inputMode}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          placeholder={field.placeholder}
          maxLength={500}
        />
      </Form.Item>
      <Form.Item label="Tugmadagi yozuv" htmlFor="adm-re-button-text">
        <Input
          id="adm-re-button-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={BUTTON_DEFAULT_TEXT[kind]}
          maxLength={80}
          showCount
        />
      </Form.Item>
      <Form.Item label="Joylashuvi">
        <Segmented
          value={align}
          onChange={(next) => setAlign(next as ButtonAlign)}
          options={[
            { value: 'left', label: 'Chapda' },
            { value: 'center', label: 'Markazda' },
            { value: 'right', label: 'Oʻngda' },
          ]}
        />
      </Form.Item>
    </DialogFrame>
  );
}

/* ---------- Rasm tavsifi ---------- */

export function ImageDialog({
  attrs,
  onSave,
  onClose,
}: {
  attrs: ImageAttrs;
  onSave(attrs: ImageAttrs): void;
  onClose(): void;
}) {
  const [alt, setAlt] = useState(attrs.alt ?? '');
  const [caption, setCaption] = useState(attrs.caption ?? '');
  return (
    <DialogFrame
      title="Rasm tavsifi"
      onClose={onClose}
      onSubmit={() => {
        onSave({ ...attrs, alt: shortText(alt), caption: shortText(caption) });
        onClose();
      }}
    >
      <div className="adm-re-dialog__image">
        <img src={attrs.src} alt="" />
      </div>
      <Form.Item
        label="Rasmda nima bor (alt)"
        htmlFor="adm-re-image-alt"
        help="Google va ekran oʻquvchi dastur uchun. Masalan: «Oq paxta futbolka, old tomoni»"
      >
        <Input
          id="adm-re-image-alt"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- oyna shu maydonni toʻldirish uchun ochiladi
          autoFocus
          value={alt}
          onChange={(event) => setAlt(event.target.value)}
          maxLength={500}
        />
      </Form.Item>
      <Form.Item label="Rasm ostidagi yozuv" htmlFor="adm-re-image-caption" help="Saytda rasm ostida chiqadi">
        <Input
          id="adm-re-image-caption"
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          maxLength={500}
        />
      </Form.Item>
    </DialogFrame>
  );
}
