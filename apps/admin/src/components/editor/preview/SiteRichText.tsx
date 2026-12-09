import { Fragment, useState, type CSSProperties, type ReactNode } from 'react';
import type { EditorLang, EditorMark, EditorNode } from '../doc';
import { instagramVideo, youtubeVideo } from '../links';
import {
  SiteAlertIcon,
  SiteChevronDownIcon,
  SiteInfoIcon,
  SiteInstagramIcon,
  SitePhoneIcon,
  SitePlayIcon,
  SiteTelegramIcon,
  SiteWhatsappIcon,
} from '../icons';
import './site-rich-text.css';

/*
 * Saytdagi ko'rinish — apps/web `components/rich-text/RichText.tsx` (FE-12) ning nusxasi: o'sha tugunlar, o'sha
 * tartib va o'sha qoidalar (bo'sh paragraf, bo'sh ro'yxat/jadval/galereya chiqmaydi, ketma-ket savol-javob bitta
 * ro'yxat, marklar tartibi). Tailwind klasslari `site-rich-text.css` da oddiy CSS: `data-mode="desktop"` — saytning
 * `md:` (≥ 900 px) holati, `mobile` — telefon (390 px). Sayt rendereri o'zgarsa — shu fayl ham.
 *
 * Bu faqat oldindan ko'rish: havolalar bosilmaydi, video o'ynamaydi (muqova ko'rinadi), rasm kattalashmaydi.
 */

type Attrs = Record<string, unknown>;
export type PreviewMode = 'desktop' | 'mobile';
/** `product` — mahsulot tavsifi, `delivery` — «To'lov va yetkazish», `page` — statik sahifa */
export type PreviewVariant = 'product' | 'delivery' | 'page';

const MESSAGES = {
  uz: {
    description: 'Tavsif',
    delivery: 'Toʻlov va yetkazish',
    table: 'Jadval',
    youtube: 'YouTube video',
    playVideo: 'Videoni koʻrish',
    instagramReels: 'Instagram Reels',
    telegram: 'Telegramda yozish',
    phone: 'Qoʻngʻiroq qilish',
    whatsapp: 'WhatsApp',
    link: 'Batafsil',
  },
  ru: {
    description: 'Описание',
    delivery: 'Оплата и доставка',
    table: 'Таблица',
    youtube: 'Видео YouTube',
    playVideo: 'Смотреть видео',
    instagramReels: 'Instagram Reels',
    telegram: 'Написать в Telegram',
    phone: 'Позвонить',
    whatsapp: 'WhatsApp',
    link: 'Подробнее',
  },
} as const;

type Messages = (typeof MESSAGES)[EditorLang];

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const int = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
const pick = <T,>(table: Record<string, T>, key: unknown): T | undefined =>
  typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;
const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

type Dimension = { px: number } | { percent: number };
function dimension(value: unknown): Dimension | null {
  if (typeof value === 'number') {
    const px = Math.round(value);
    return Number.isFinite(value) && px >= 1 && px <= 10_000 ? { px } : null;
  }
  const match = typeof value === 'string' ? /^(\d{1,4}(?:\.\d{1,2})?)(px|%)?$/.exec(value.trim()) : null;
  if (!match) return null;
  const number = Number(match[1]);
  if (match[2] === '%') return number > 0 && number <= 100 ? { percent: number } : null;
  const px = Math.round(number);
  return px >= 1 && px <= 10_000 ? { px } : null;
}
const px = (value: unknown): number | null => {
  const size = dimension(value);
  return size && 'px' in size ? size.px : null;
};

const COLOR = /^#[0-9a-f]{6}$/i;
const color = (value: unknown): string | null => (typeof value === 'string' && COLOR.test(value) ? value : null);

/** Sayt `safeHref`: https/http, `/yo'l`, `tel:`, `mailto:` */
function safeHref(value: unknown): { href: string; external: boolean } | null {
  const href = str(value);
  if (!href) return null;
  if (/^https?:\/\//i.test(href)) {
    try {
      return { href: new URL(href).toString(), external: true };
    } catch {
      return null;
    }
  }
  if (/^(?:tel|mailto):/i.test(href)) return { href, external: false };
  if (href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\')) return { href, external: false };
  return null;
}
const mediaUrl = (value: unknown): string | null => {
  const link = safeHref(value);
  return link?.external ? link.href : null;
};

const DANGEROUS = new Set([
  'script',
  'style',
  'iframe',
  'frame',
  'object',
  'embed',
  'html',
  'rawHtml',
  'raw',
  'noscript',
]);

interface Ctx {
  t: Messages;
  product: boolean;
  mode: PreviewMode;
}

const BUTTON_TEXT = { telegram: 'telegram', phone: 'phone', whatsapp: 'whatsapp', link: 'link' } as const;

function buttonLink(attrs: Attrs) {
  const kind = String(attrs.kind);
  const link = safeHref(attrs.href);
  return link && pick(BUTTON_TEXT, kind) ? { kind: kind as keyof typeof BUTTON_TEXT, link } : null;
}

function visible(node: EditorNode): boolean {
  const attrs = node.attrs ?? {};
  if (DANGEROUS.has(node.type)) return false;
  switch (node.type) {
    case 'text':
      return !!node.text?.trim();
    case 'horizontalRule':
      return true;
    case 'image':
    case 'video':
      return mediaUrl(attrs.src) !== null;
    case 'youtube':
      return youtubeVideo(str(attrs.src)) !== null;
    case 'instagram':
      return instagramVideo(attrs.src) !== null;
    case 'button':
      return buttonLink(attrs) !== null;
    default:
      return !!node.content?.some(visible);
  }
}

const isBlankParagraph = (node: EditorNode) => node.type === 'paragraph' && !visible(node);

function trimBlank(nodes: EditorNode[]): EditorNode[] {
  let start = 0;
  let end = nodes.length;
  while (start < end && isBlankParagraph(nodes[start] as EditorNode)) start++;
  while (end > start && isBlankParagraph(nodes[end - 1] as EditorNode)) end--;
  return nodes.slice(start, end);
}

/* ---------- Matn ---------- */

const MARK_ORDER: Record<string, number> = { textStyle: 1, highlight: 1, bold: 2, link: 3 };
const markOrder = (mark: EditorMark): number => pick(MARK_ORDER, mark.type) ?? 0;

function applyMark(mark: EditorMark, child: ReactNode, linked: boolean): ReactNode {
  switch (mark.type) {
    case 'bold':
      return <strong className={linked ? 'nf-b' : 'nf-b nf-b--ink'}>{child}</strong>;
    case 'italic':
      return <em>{child}</em>;
    case 'underline':
      return <u>{child}</u>;
    case 'strike':
      return <s>{child}</s>;
    case 'textStyle': {
      const value = color(mark.attrs?.color);
      return value ? <span style={{ color: value }}>{child}</span> : child;
    }
    case 'highlight': {
      const value = color(mark.attrs?.color);
      return (
        <mark className="nf-mark" style={value ? { backgroundColor: value } : undefined}>
          {child}
        </mark>
      );
    }
    case 'link': {
      const link = safeHref(mark.attrs?.href);
      if (!link) return child;
      return (
        <a href={link.href} className="nf-link" onClick={(event) => event.preventDefault()}>
          {child}
        </a>
      );
    }
    default:
      return child;
  }
}

function inline(node: EditorNode): ReactNode {
  if (node.type === 'hardBreak') return <br />;
  if (node.type !== 'text' || !node.text) return null;
  const marks = [...(node.marks ?? [])].sort((a, b) => markOrder(a) - markOrder(b));
  const linked = marks.some((mark) => mark.type === 'link' && safeHref(mark.attrs?.href) !== null);
  return marks.reduce<ReactNode>((child, mark) => applyMark(mark, child, linked), node.text);
}

function Inline({ nodes }: { nodes: EditorNode[] | undefined }) {
  if (!nodes?.length) return null;
  return nodes.map((node, index) => <Fragment key={index}>{inline(node)}</Fragment>);
}

/* ---------- Bloklar ---------- */

function Blocks({ nodes, ctx }: { nodes: EditorNode[] | undefined; ctx: Ctx }) {
  if (!nodes?.length) return null;
  const blocks = trimBlank(nodes);
  const out: ReactNode[] = [];
  for (let index = 0; index < blocks.length; index++) {
    const node = blocks[index] as EditorNode;
    if (node.type === 'details' && blocks[index + 1]?.type === 'details') {
      const start = index;
      while (blocks[index + 1]?.type === 'details') index++;
      out.push(
        <div key={start} className="nf-faq-group">
          {blocks.slice(start, index + 1).map((item, offset) => (
            <Block key={offset} node={item} ctx={ctx} />
          ))}
        </div>,
      );
    } else {
      out.push(<Block key={index} node={node} ctx={ctx} />);
    }
  }
  return out;
}

const HEADING_TAG = {
  page: { 2: 'h2', 3: 'h3', 4: 'h4' },
  product: { 2: 'h3', 3: 'h4', 4: 'h5' },
} as const;

const ALIGN: Record<string, string> = { left: 'nf-al', center: 'nf-ac', right: 'nf-ar', justify: 'nf-aj' };
const alignClass = (attrs: Attrs | undefined) => pick(ALIGN, attrs?.textAlign) ?? null;

const CALLOUT: Record<string, { className: string; Icon: typeof SiteInfoIcon }> = {
  info: { className: 'nf-callout--info', Icon: SiteInfoIcon },
  success: { className: 'nf-callout--success', Icon: SiteInfoIcon },
  warning: { className: 'nf-callout--warning', Icon: SiteAlertIcon },
  danger: { className: 'nf-callout--danger', Icon: SiteAlertIcon },
};

const LIST_STYLE: Record<string, string> = {
  '1': 'decimal',
  a: 'lower-alpha',
  A: 'upper-alpha',
  i: 'lower-roman',
  I: 'upper-roman',
};

function Block({ node, ctx }: { node: EditorNode; ctx: Ctx }): ReactNode {
  const attrs = node.attrs ?? {};
  const variant = ctx.product ? 'product' : 'page';
  switch (node.type) {
    case 'paragraph':
      if (!node.content?.length) return <p aria-hidden="true" className="nf-blank" />;
      return (
        <p className={alignClass(attrs) ?? undefined}>
          <Inline nodes={node.content} />
        </p>
      );

    case 'heading': {
      if (!visible(node)) return null;
      const level = (int(attrs.level, 2, 4) ?? 2) as 2 | 3 | 4;
      const Tag = HEADING_TAG[variant][level];
      return (
        <Tag className={cx('nf-h', `nf-h--${variant}`, `nf-h--${variant}-${level}`, alignClass(attrs))}>
          <Inline nodes={node.content} />
        </Tag>
      );
    }

    case 'bulletList':
      if (!visible(node)) return null;
      return (
        <ul className="nf-ul">
          <Blocks nodes={node.content} ctx={ctx} />
        </ul>
      );

    case 'orderedList': {
      if (!visible(node)) return null;
      const type = String(attrs.type);
      const start = int(attrs.start, 0, 1_000_000);
      return (
        <ol
          type={pick(LIST_STYLE, type) ? (type as '1' | 'a' | 'A' | 'i' | 'I') : undefined}
          start={start !== null && start !== 1 ? start : undefined}
          className="nf-ol"
          style={{ listStyleType: pick(LIST_STYLE, type) ?? 'decimal' }}
        >
          {(node.content ?? []).map((item, index) =>
            item.type === 'listItem' && !visible(item) ? (
              <li key={index} aria-hidden="true" className="nf-blank" />
            ) : (
              <Block key={index} node={item} ctx={ctx} />
            ),
          )}
        </ol>
      );
    }

    case 'listItem':
      if (!visible(node)) return null;
      return (
        <li className="nf-li">
          <Blocks nodes={node.content} ctx={ctx} />
        </li>
      );

    case 'blockquote':
      if (!visible(node)) return null;
      return (
        <blockquote className="nf-quote">
          <Blocks nodes={node.content} ctx={ctx} />
        </blockquote>
      );

    case 'horizontalRule':
      return <hr className="nf-hr" />;

    case 'callout': {
      if (!visible(node)) return null;
      const callout = pick(CALLOUT, attrs.variant) ?? CALLOUT.info;
      if (!callout) return null;
      const { Icon } = callout;
      return (
        <div role="note" className={cx('nf-callout', callout.className)}>
          <Icon size={ctx.product && ctx.mode === 'desktop' ? 22 : 20} className="nf-callout__icon" />
          <div className="nf-callout__body">
            <Blocks nodes={node.content} ctx={ctx} />
          </div>
        </div>
      );
    }

    case 'details': {
      if (!visible(node)) return null;
      const summary = node.content?.find((child) => child.type === 'detailsSummary');
      const body = node.content?.find((child) => child.type === 'detailsContent');
      return <Faq summary={summary} body={body} open={attrs.open === true} ctx={ctx} />;
    }

    case 'table':
      if (!visible(node)) return null;
      return <Table node={node} ctx={ctx} />;

    case 'image': {
      const src = mediaUrl(attrs.src);
      return src ? <Figure src={src} attrs={attrs} ctx={ctx} /> : null;
    }

    case 'gallery':
      return <Gallery node={node} ctx={ctx} />;

    case 'youtube':
      return <YouTube attrs={attrs} ctx={ctx} />;

    case 'instagram':
      return <Instagram attrs={attrs} ctx={ctx} />;

    case 'video': {
      const src = mediaUrl(attrs.src);
      if (!src) return null;
      const poster = mediaUrl(attrs.poster) ?? undefined;
      return (
        <div className="nf-video">
          {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- oldindan ko'rish, subtitr sxemada yo'q */}
          <video src={src} poster={poster} controls playsInline preload="none" className="nf-video__file" />
        </div>
      );
    }

    case 'button':
      return <SiteButton attrs={attrs} ctx={ctx} />;

    case 'sharedBlock':
    case 'detailsContent':
      return <Blocks nodes={node.content} ctx={ctx} />;

    default:
      if (DANGEROUS.has(node.type)) return null;
      if (node.content?.some((child) => child.type === 'text')) {
        return (
          <p>
            <Inline nodes={node.content} />
          </p>
        );
      }
      return visible(node) ? <Blocks nodes={node.content} ctx={ctx} /> : null;
  }
}

/** `<details>` — oldindan ko'rishda ham ochib-yopiladi */
function Faq({
  summary,
  body,
  open,
  ctx,
}: {
  summary: EditorNode | undefined;
  body: EditorNode | undefined;
  open: boolean;
  ctx: Ctx;
}) {
  const [isOpen, setOpen] = useState(open);
  return (
    <details
      open={isOpen}
      className="nf-faq"
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="nf-faq__q">
        <span className="nf-minw0">
          <Inline nodes={summary?.content} />
        </span>
        <SiteChevronDownIcon size={18} className="nf-faq__chevron" />
      </summary>
      <div className="nf-faq__a">
        <Blocks nodes={body?.content} ctx={ctx} />
      </div>
    </details>
  );
}

function Table({ node, ctx }: { node: EditorNode; ctx: Ctx }) {
  const rows = (node.content ?? []).filter((row) => row.type === 'tableRow');
  if (!rows.length) return null;
  const first = rows[0];
  const firstCells = first?.content ?? [];
  const headerRow =
    firstCells.length > 0 &&
    firstCells.every((cell) => cell.type === 'tableHeader' && (int(cell.attrs?.rowspan, 2, 200) ?? 1) === 1);

  const renderRow = (row: EditorNode, rowIndex: number) => {
    const headerOnly = (row.content ?? []).every((cell) => cell.type === 'tableHeader');
    return (
      <tr key={rowIndex}>
        {(row.content ?? []).map((cell, cellIndex) => {
          const header = cell.type === 'tableHeader';
          const Tag = header ? 'th' : 'td';
          const cellAttrs = cell.attrs ?? {};
          const widths = Array.isArray(cellAttrs.colwidth)
            ? cellAttrs.colwidth.filter((w) => int(w, 20, 2000) !== null)
            : [];
          const width = widths.length ? (widths as number[]).reduce((sum, w) => sum + w, 0) : null;
          return (
            <Tag
              key={cellIndex}
              colSpan={int(cellAttrs.colspan, 2, 50) ?? undefined}
              rowSpan={int(cellAttrs.rowspan, 2, 200) ?? undefined}
              scope={header ? (headerOnly ? 'col' : 'row') : undefined}
              style={width ? ({ minWidth: width } satisfies CSSProperties) : undefined}
              className={cx('nf-cell', header && 'nf-cell--head')}
            >
              {ctx.product ? (
                <div className="nf-cell__inner">
                  <Blocks nodes={cell.content} ctx={ctx} />
                </div>
              ) : (
                <Blocks nodes={cell.content} ctx={ctx} />
              )}
            </Tag>
          );
        })}
      </tr>
    );
  };

  return (
    <div role="region" aria-label={ctx.t.table} className="nf-table-wrap">
      <table className={cx('nf-table', ctx.product && 'nf-table--product')}>
        {headerRow && first && <thead>{renderRow(first, 0)}</thead>}
        <tbody>{rows.map((row, rowIndex) => (headerRow && rowIndex === 0 ? null : renderRow(row, rowIndex)))}</tbody>
      </table>
    </div>
  );
}

const IMAGE_ALIGN: Record<string, string> = { left: 'nf-fig--left', center: 'nf-fig--center', right: 'nf-fig--right' };
const IMAGE_ITEMS: Record<string, string> = {
  left: 'nf-items-start',
  center: 'nf-items-center',
  right: 'nf-items-end',
};

function Figure({ src, attrs, ctx, inGallery }: { src: string; attrs: Attrs; ctx: Ctx; inGallery?: boolean }) {
  const caption = str(attrs.caption);
  const size = dimension(attrs.width);
  const percent = inGallery ? null : size && 'percent' in size ? size.percent : null;
  const width = px(attrs.width);
  const height = px(attrs.height);
  const sized = !inGallery && width !== null && height !== null;
  const img = (
    <img
      src={src}
      alt={str(attrs.alt) ?? str(attrs.caption) ?? ''}
      title={str(attrs.title) ?? undefined}
      width={width ?? undefined}
      height={height ?? undefined}
      loading="lazy"
      decoding="async"
      className={cx(
        'nf-img',
        inGallery && 'nf-img--tile',
        percent !== null && 'nf-w-full',
        ctx.product && sized && 'nf-img--fill',
      )}
    />
  );
  let media: ReactNode = img;
  if (ctx.product) {
    media = inGallery ? (
      <span className="nf-tile">{img}</span>
    ) : sized ? (
      <span className="nf-sized" style={{ width: width ?? undefined, aspectRatio: `${width} / ${height}` }}>
        {img}
      </span>
    ) : (
      img
    );
  }
  const wrapCaption = !inGallery && percent === null && pick(IMAGE_ALIGN, attrs.align) !== undefined;
  return (
    <figure
      className={cx(
        'nf-fig',
        inGallery ? 'nf-minw0' : pick(IMAGE_ALIGN, attrs.align),
        !inGallery && percent === null && (pick(IMAGE_ITEMS, attrs.align) ?? 'nf-items-start'),
        wrapCaption && caption && 'nf-fig--caption',
      )}
      style={percent !== null ? { width: `${percent}%` } : undefined}
    >
      {media}
      {caption && <figcaption className={cx('nf-caption', wrapCaption && 'nf-caption--wrap')}>{caption}</figcaption>}
    </figure>
  );
}

function Gallery({ node, ctx }: { node: EditorNode; ctx: Ctx }) {
  const items = (node.content ?? [])
    .filter((child) => child.type === 'image')
    .map((child) => ({ attrs: child.attrs ?? {}, src: mediaUrl(child.attrs?.src) }))
    .filter((item): item is { attrs: Attrs; src: string } => item.src !== null)
    .slice(0, 4);
  const only = items[0];
  if (!only) return null;
  if (items.length === 1) return <Figure src={only.src} attrs={only.attrs} ctx={ctx} />;
  return (
    <div
      className={cx(
        'nf-gallery',
        items.length === 3 ? 'nf-gallery--3' : 'nf-gallery--2',
        ctx.product && items.length === 4 && 'nf-gallery--4',
      )}
    >
      {items.map((item, index) => (
        <Figure key={index} src={item.src} attrs={item.attrs} ctx={ctx} inGallery />
      ))}
    </div>
  );
}

function PlayBadge() {
  return (
    <span className="nf-play">
      <span className="nf-play__circle">
        <SitePlayIcon size={28} className="nf-play__icon" />
      </span>
    </span>
  );
}

function YouTube({ attrs, ctx }: { attrs: Attrs; ctx: Ctx }) {
  const video = youtubeVideo(str(attrs.src));
  if (!video) return null;
  if (ctx.product) {
    return (
      <span className="nf-yt" role="img" aria-label={`${ctx.t.playVideo}: ${ctx.t.youtube}`}>
        <img src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`} alt="" loading="lazy" className="nf-yt__thumb" />
        <PlayBadge />
      </span>
    );
  }
  const start = int(attrs.start, 1, 86_400) ?? video.start;
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${video.id}${start ? `?start=${start}` : ''}`}
      title={ctx.t.youtube}
      loading="lazy"
      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      referrerPolicy="strict-origin-when-cross-origin"
      className="nf-yt nf-yt--frame"
    />
  );
}

function Instagram({ attrs, ctx }: { attrs: Attrs; ctx: Ctx }) {
  const video = instagramVideo(attrs.src);
  if (!video) return null;
  if (!ctx.product) {
    return (
      <div className="nf-ig">
        <div className="nf-ig__frame">
          <iframe
            src={`${video.src}embed/`}
            title={ctx.t.instagramReels}
            loading="lazy"
            scrolling="no"
            allow="encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      </div>
    );
  }
  return (
    <div className="nf-ig">
      <span className="nf-ig__cover" role="img" aria-label={`${ctx.t.playVideo}: ${ctx.t.instagramReels}`}>
        <span className="nf-ig__label">
          <SiteInstagramIcon size={22} />
          {ctx.t.instagramReels}
        </span>
        <PlayBadge />
      </span>
    </div>
  );
}

const BUTTON_ALIGN: Record<string, string> = { left: 'nf-self-start', center: 'nf-self-center', right: 'nf-self-end' };

function SiteButton({ attrs, ctx }: { attrs: Attrs; ctx: Ctx }) {
  const button = buttonLink(attrs);
  if (!button) return null;
  const { kind } = button;
  const text = str(attrs.text) ?? ctx.t[kind];
  const className = cx(
    'nf-btn',
    pick(BUTTON_ALIGN, attrs.align) ?? 'nf-self-start',
    ctx.product ? 'nf-btn--product' : kind === 'link' ? 'nf-btn--outline' : 'nf-btn--primary',
  );
  const icon =
    kind === 'telegram' ? (
      <SiteTelegramIcon size={18} className="nf-shrink0" />
    ) : kind === 'phone' ? (
      <SitePhoneIcon size={18} className="nf-shrink0" />
    ) : kind === 'whatsapp' ? (
      <SiteWhatsappIcon size={18} className="nf-shrink0" />
    ) : null;
  return (
    <a href={button.link.href} className={className} onClick={(event) => event.preventDefault()}>
      {icon}
      <span className="nf-minw0 nf-break">{text}</span>
    </a>
  );
}

export function hasSiteContent(doc: EditorNode | null | undefined): boolean {
  return !!doc && visible(doc);
}

export interface SiteRichTextProps {
  doc: EditorNode | null | undefined;
  lang: EditorLang;
  mode: PreviewMode;
  variant: PreviewVariant;
  /** Faqat matn (bo'lim sarlavhasisiz) — umumiy blok ko'rinishi uchun */
  bare?: boolean;
}

/** Saytdagidek: mahsulotda «Tavsif» bo'limi sarlavhasi bilan, «To'lov va yetkazish» — kulrang qutida */
export function SiteRichText({ doc, lang, mode, variant, bare }: SiteRichTextProps) {
  const t = MESSAGES[lang];
  const ctx: Ctx = { t, product: variant !== 'page', mode };
  const content = hasSiteContent(doc) ? (
    <div className={cx('nf-rt', variant === 'delivery' && 'nf-rt--delivery', variant === 'page' && 'nf-rt--page')}>
      <Blocks nodes={doc?.content} ctx={ctx} />
    </div>
  ) : null;
  return (
    <div className="nf-site" data-mode={mode} lang={lang}>
      {variant === 'page' || bare ? (
        content
      ) : (
        <section className={cx('nf-section', `nf-section--${variant}`)}>
          <h2 className="nf-section__title">{variant === 'delivery' ? t.delivery : t.description}</h2>
          {content}
        </section>
      )}
    </div>
  );
}
