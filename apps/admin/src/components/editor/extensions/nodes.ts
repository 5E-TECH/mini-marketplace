import { Node } from '@tiptap/core';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { IMAGE_ATTR_DEFAULTS, type ImageAttrs } from '../convert';
import {
  buttonHref,
  cleanText,
  instagramVideo,
  isMediaUrl,
  youtubeVideo,
  type ButtonKind,
  BUTTON_KINDS,
} from '../links';
import { ButtonView } from '../views/ButtonView';
import { CalloutView } from '../views/CalloutView';
import { GalleryView } from '../views/GalleryView';
import { ImageView } from '../views/ImageView';
import { EmbedView } from '../views/EmbedView';
import { SharedBlockView } from '../views/SharedBlockView';

/*
 * Muharrir tugunlari — docs/editor.md dagi nomlar va atributlar. `renderHTML` — nusxalash (clipboard) uchun:
 * API'ning HTML importi (`html-to-doc.ts`) shu ko'rinishni taniydi (`data-type`), muharrirning o'zi ham
 * `parseHTML` bilan aynan qaytarib o'qiydi. Muharrir ichida esa har biri o'z React ko'rinishi bilan.
 */

const ALIGNS = ['left', 'center', 'right'] as const;
const align = (value: string | null | undefined) =>
  value && (ALIGNS as readonly string[]).includes(value) ? (value as (typeof ALIGNS)[number]) : null;

/** Rasm o'lchami (API `dimension`): px son yoki «50%» / «300px» */
export function dimension(value: unknown): number | string | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 && value <= 10_000 ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (/^\d{1,4}$/.test(text)) return dimension(Number(text));
  return /^\d{1,4}(\.\d{1,2})?(px|%)?$/.test(text) ? text : null;
}

const shortText = (value: string | null | undefined) => {
  const text = value ? cleanText(value).trim().slice(0, 500) : '';
  return text || null;
};

/** Hujjat: yuqori qavatda umumiy blok ham bo'lishi mumkin (faqat mahsulot matnida) */
export const createDocument = (sharedBlocks: boolean) =>
  Node.create({
    name: 'doc',
    topNode: true,
    content: sharedBlocks ? '(block | sharedBlock)+' : 'block+',
  });

/* ---------- Eslatma ---------- */

export const CALLOUT_VARIANTS = ['info', 'success', 'warning', 'danger'] as const;
export type CalloutVariant = (typeof CALLOUT_VARIANTS)[number];

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: 'info',
        parseHTML: (element) => {
          const value = element.getAttribute('data-variant');
          return (CALLOUT_VARIANTS as readonly (string | null)[]).includes(value) ? value : 'info';
        },
        renderHTML: (attrs) => ({ 'data-variant': attrs.variant as string }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-type': 'callout' }, 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },
});

/* ---------- Savol-javob: muharrirda doim ochiq (javobni yozish uchun), saytda yopiq ---------- */

function openBox(type: string, className: string) {
  return () => () => {
    const dom = document.createElement('div');
    dom.dataset.type = type;
    dom.className = className;
    return { dom, contentDOM: dom };
  };
}

export const FaqDetails = Details.extend({ addNodeView: openBox('details', 'adm-re-details') });
export const FaqContent = DetailsContent.extend({ addNodeView: openBox('detailsContent', 'adm-re-details__body') });
export { DetailsSummary as FaqSummary };

/* ---------- Rasm ---------- */

const imageFromElement = (img: HTMLImageElement, figure?: HTMLElement): Partial<ImageAttrs> | false => {
  const src = img.getAttribute('src');
  if (!isMediaUrl(src, 'image')) return false;
  const data = figure ?? img;
  const mediaId = Number(data.getAttribute('data-media-id'));
  return {
    src,
    alt: shortText(img.getAttribute('alt')),
    title: shortText(img.getAttribute('title')),
    caption: shortText(figure?.querySelector('figcaption')?.textContent),
    width: dimension(data.getAttribute('data-width') ?? img.getAttribute('width')),
    height: dimension(data.getAttribute('data-height') ?? img.getAttribute('height')),
    align: align(data.getAttribute('data-align')),
    mediaId: Number.isInteger(mediaId) && mediaId > 0 ? mediaId : null,
  };
};

export function imageDomSpec(attrs: ImageAttrs) {
  const data: Record<string, string> = { 'data-type': 'image' };
  if (attrs.align) data['data-align'] = attrs.align;
  if (attrs.width !== null) data['data-width'] = String(attrs.width);
  if (attrs.height !== null) data['data-height'] = String(attrs.height);
  if (attrs.mediaId !== null) data['data-media-id'] = String(attrs.mediaId);
  const img: Record<string, string> = { src: attrs.src };
  if (attrs.alt) img.alt = attrs.alt;
  if (attrs.title) img.title = attrs.title;
  if (typeof attrs.width === 'number') img.width = String(attrs.width);
  if (typeof attrs.height === 'number') img.height = String(attrs.height);
  return attrs.caption
    ? (['figure', data, ['img', img], ['figcaption', {}, attrs.caption]] as const)
    : (['figure', data, ['img', img]] as const);
}

export const ImageNode = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: { default: null },
      ...Object.fromEntries(Object.keys(IMAGE_ATTR_DEFAULTS).map((key) => [key, { default: null }])),
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-type="image"]',
        getAttrs: (element) => {
          const img = element.querySelector('img');
          return img ? imageFromElement(img, element) : false;
        },
      },
      {
        tag: 'figure',
        getAttrs: (element) => {
          const img = element.querySelector('img');
          return img ? imageFromElement(img, element) : false;
        },
      },
      { tag: 'img[src]', getAttrs: (element) => imageFromElement(element as HTMLImageElement) },
    ];
  },

  renderHTML({ node }) {
    return imageDomSpec(node.attrs as ImageAttrs) as never;
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});

/* ---------- Galereya (2–4 rasm) ---------- */

export const Gallery = Node.create({
  name: 'gallery',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      images: {
        default: [],
        parseHTML: (element) =>
          [...element.querySelectorAll('img')]
            .map((img) => imageFromElement(img, img.closest('figure') ?? undefined))
            .filter((attrs): attrs is Partial<ImageAttrs> => attrs !== false)
            .map((attrs) => ({ ...IMAGE_ATTR_DEFAULTS, ...attrs })),
        rendered: false,
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="gallery"]', priority: 60 }];
  },

  renderHTML({ node }) {
    const images = (node.attrs.images as ImageAttrs[]).map((attrs) => imageDomSpec(attrs));
    return ['div', { 'data-type': 'gallery' }, ...images] as never;
  },

  addNodeView() {
    return ReactNodeViewRenderer(GalleryView);
  },
});

/* ---------- Video: YouTube, Instagram Reels, o'z fayli ---------- */

export const Youtube = Node.create({
  name: 'youtube',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    // `start` doim son: API `start: null` ni 0 ga aylantiradi — saqlab qayta ochganda farq qilmasin
    return { src: { default: null }, start: { default: 0 } };
  },

  parseHTML() {
    const attrs = (url: string | null) => {
      const video = youtubeVideo(url);
      return video ? { src: video.src, start: video.start ?? 0 } : false;
    };
    return [
      {
        tag: 'div[data-type="youtube"]',
        priority: 60,
        getAttrs: (element) => {
          const parsed = attrs(element.getAttribute('data-src'));
          if (!parsed) return false;
          const start = Number(element.getAttribute('data-start'));
          return { ...parsed, start: Number.isInteger(start) && start >= 0 && start <= 86_400 ? start : parsed.start };
        },
      },
      { tag: 'iframe[src]', getAttrs: (element) => attrs(element.getAttribute('src')) },
    ];
  },

  renderHTML({ node }) {
    const video = youtubeVideo(node.attrs.src);
    const start = node.attrs.start as number;
    const embed = video ? `https://www.youtube-nocookie.com/embed/${video.id}${start ? `?start=${start}` : ''}` : '';
    return [
      'div',
      { 'data-type': 'youtube', 'data-src': node.attrs.src as string, 'data-start': String(start) },
      ['iframe', { src: embed, allowfullscreen: 'true' }],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmbedView);
  },
});

export const Instagram = Node.create({
  name: 'instagram',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return { src: { default: null } };
  },

  parseHTML() {
    const attrs = (url: string | null) => {
      const video = instagramVideo(url);
      return video ? { src: video.src } : false;
    };
    return [
      {
        tag: 'div[data-type="instagram"]',
        priority: 60,
        getAttrs: (element) => attrs(element.getAttribute('data-src')),
      },
      {
        tag: 'blockquote.instagram-media',
        priority: 60,
        getAttrs: (element) => attrs(element.getAttribute('data-instgrm-permalink')),
      },
      { tag: 'iframe[src]', getAttrs: (element) => attrs(element.getAttribute('src')) },
    ];
  },

  renderHTML({ node }) {
    return ['div', { 'data-type': 'instagram', 'data-src': node.attrs.src as string }];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmbedView);
  },
});

export const VideoFile = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return { src: { default: null }, poster: { default: null } };
  },

  parseHTML() {
    return [
      {
        tag: 'video',
        getAttrs: (element) => {
          const src = element.getAttribute('src') ?? element.querySelector('source')?.getAttribute('src') ?? null;
          if (!isMediaUrl(src, 'video')) return false;
          const poster = element.getAttribute('poster');
          return { src, poster: isMediaUrl(poster, 'image') ? poster : null };
        },
      },
    ];
  },

  renderHTML({ node }) {
    const attrs: Record<string, string> = { src: node.attrs.src as string, controls: 'true' };
    if (node.attrs.poster) attrs.poster = node.attrs.poster as string;
    return ['video', attrs];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmbedView);
  },
});

/* ---------- Tugma ---------- */

export const EditorButton = Node.create({
  name: 'button',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      kind: { default: 'link' },
      text: { default: '' },
      href: { default: null },
      align: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'a[data-type="button"]',
        // Havola belgisidan (`a[href]`) oldin
        priority: 60,
        getAttrs: (element) => {
          const raw = element.getAttribute('data-kind');
          const kind: ButtonKind = (BUTTON_KINDS as readonly (string | null)[]).includes(raw)
            ? (raw as ButtonKind)
            : 'link';
          // API qoidasi (`buttonHref`): yaroqsiz havola (javascript:, data:, boshqa turdagi manzil) — tugma emas, matn
          // havola belgisi qoidasiga o'tadi (u ham tekshiradi)
          const href = buttonHref(kind, element.getAttribute('href'));
          if (!href) return false;
          return {
            kind,
            text: shortText(element.textContent)?.slice(0, 80) ?? '',
            href,
            align: align(element.getAttribute('data-align')),
          };
        },
      },
    ];
  },

  renderHTML({ node }) {
    const href = buttonHref(node.attrs.kind as ButtonKind, node.attrs.href);
    const attrs: Record<string, string> = { 'data-type': 'button', 'data-kind': node.attrs.kind as string };
    if (href) attrs.href = href;
    if (node.attrs.align) attrs['data-align'] = node.attrs.align as string;
    return ['a', attrs, (node.attrs.text as string) || ' '];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ButtonView);
  },
});

/* ---------- Umumiy blok (shablon): mahsulot matnida, faqat yuqori qavatda ---------- */

export const SharedBlock = Node.create({
  name: 'sharedBlock',
  group: 'sharedBlock',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      templateId: {
        default: null,
        parseHTML: (element) => {
          const id = Number(element.getAttribute('data-template-id'));
          return Number.isInteger(id) && id > 0 ? id : null;
        },
        renderHTML: (attrs) => ({ 'data-template-id': String(attrs.templateId) }),
      },
      // Shablon matni (saqlash formatida `content`) — muharrirda o'zgarmaydi
      content: { default: [], rendered: false, parseHTML: () => [] },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="shared-block"]', priority: 60 }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-type': 'shared-block' }];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SharedBlockView);
  },
});
