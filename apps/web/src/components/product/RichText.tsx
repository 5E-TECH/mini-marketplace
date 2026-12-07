import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronDownIcon, InfoCircleIcon, PhoneIcon, TelegramIcon, WhatsappIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { isLocale, localePath, type Locale } from '@/i18n/config';
import type { EditorDoc, EditorMark, EditorNode } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { parseColor } from '@/lib/color';
import { parseVideo } from '@/lib/product';
import { DeferredMedia } from './DeferredMedia';
import { VideoEmbed } from './VideoEmbed';

/**
 * Muharrir matni (docs/editor.md) — mahsulot tavsifi va «To'lov va yetkazish». API matnni saytga berishdan oldin
 * tozalaydi; bu yerda ham faqat ma'lum tugunlar o'z komponentlari bilan chiziladi, xom HTML hech qachon chiqmaydi.
 *
 * FE-07 doirasi: matn, sarlavha, ro'yxat, iqtibos, eslatma, savol-javob (`details`), jadval (gorizontal suriladi),
 * rasm va galereya, YouTube va video fayl, tugmalar. Noma'lum tugun — ichidagi matn bilan (matn yo'qolmaydi).
 * FE-12 qolganlarini (Instagram, galereyani kattalashtirish va h.k.) shu `BLOCKS` ro'yxatiga qo'shadi.
 */

export interface RichTextContext {
  locale: Locale;
  /** Alt-matnsiz rasm uchun (mahsulot nomi) */
  fallbackAlt: string;
  /** «Videoni ko'rish» */
  playLabel: string;
}

type Render = (node: EditorNode, ctx: RichTextContext, key: number) => ReactNode;

const ALIGN: Record<string, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
  justify: 'text-justify',
};

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);
const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
/** Video va muqova faqat http(s) manzildan */
const HTTP_URL = /^https?:\/\//i;
const align = (node: EditorNode) => ALIGN[str(node.attrs?.textAlign) ?? ''] ?? '';

/** Ichki tugunlar */
function children(node: EditorNode, ctx: RichTextContext): ReactNode {
  return node.content?.map((child, index) => renderNode(child, ctx, index));
}

/**
 * Havola manzili: `https://`, `http://`, `tel:`, `mailto:` — o'zgarishsiz; sayt yo'li (`/catalog/…`) — til bilan.
 * Boshqasi (`javascript:`, `//boshqa.uz`) — null: belgi olib tashlanadi, matn qoladi.
 */
export function safeHref(href: unknown, locale: Locale): { href: string; internal: boolean } | null {
  const value = str(href)?.trim();
  if (!value) return null;
  if (/^(?:https?:\/\/|tel:|mailto:)/i.test(value)) return { href: value, internal: false };
  if (value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')) {
    const first = value.split(/[/?#]/)[1];
    return { href: isLocale(first) ? value : localePath(locale, value), internal: true };
  }
  return null;
}

function applyMark(content: ReactNode, mark: EditorMark, ctx: RichTextContext, key: number): ReactNode {
  switch (mark.type) {
    case 'bold':
      return <strong key={key}>{content}</strong>;
    case 'italic':
      return <em key={key}>{content}</em>;
    case 'underline':
      return <u key={key}>{content}</u>;
    case 'strike':
      return <s key={key}>{content}</s>;
    case 'textStyle': {
      const color = parseColor(str(mark.attrs?.color));
      return color ? (
        <span key={key} style={{ color }}>
          {content}
        </span>
      ) : (
        content
      );
    }
    case 'highlight': {
      const color = parseColor(str(mark.attrs?.color));
      return (
        <mark
          key={key}
          className="rounded-sm bg-warn-soft px-0.5 text-inherit"
          style={color ? { backgroundColor: color } : undefined}
        >
          {content}
        </mark>
      );
    }
    case 'link': {
      const link = safeHref(mark.attrs?.href, ctx.locale);
      if (!link) return content;
      const className = 'font-medium text-brand underline underline-offset-2 hover:text-ink';
      if (link.internal) {
        return (
          <Link key={key} href={link.href} className={className}>
            {content}
          </Link>
        );
      }
      const blank = mark.attrs?.target === '_blank';
      return (
        <a
          key={key}
          href={link.href}
          target={blank ? '_blank' : undefined}
          rel={blank ? 'noopener noreferrer' : undefined}
          className={className}
        >
          {content}
        </a>
      );
    }
    default:
      return content;
  }
}

function renderText(node: EditorNode, ctx: RichTextContext, key: number): ReactNode {
  const text = node.text ?? '';
  if (!node.marks?.length) return text;
  // Tartib muhim emas — har bir belgi matnni o'raydi (havola eng tashqarida bo'lsin)
  const marks = [...node.marks].sort((a, b) => (a.type === 'link' ? 1 : 0) - (b.type === 'link' ? 1 : 0));
  return (
    <span key={key}>
      {marks.reduce<ReactNode>((content, mark, index) => applyMark(content, mark, ctx, index), text)}
    </span>
  );
}

/** Muharrir sarlavhasi bir daraja pastga suriladi: sahifadagi bo'lim sarlavhasi («Tavsif») — h2 */
const HEADING_TAG = { 2: 'h3', 3: 'h4', 4: 'h5' } as const;
const HEADING_CLASS = {
  2: 'mt-6 font-display text-h2 font-extrabold text-ink md:text-2xl md:leading-8',
  3: 'mt-5 font-display text-h3 font-bold text-ink md:text-xl md:leading-7',
  4: 'mt-4 text-[15px] leading-6 font-bold text-ink md:text-base',
} as const;

const CALLOUT: Record<string, { box: string; icon: string }> = {
  info: { box: 'bg-surface', icon: 'text-brand' },
  success: { box: 'bg-ok-soft', icon: 'text-ok' },
  warning: { box: 'bg-warn-soft', icon: 'text-warn-ink' },
  danger: { box: 'bg-sale-soft', icon: 'text-sale' },
};

function renderImage(node: EditorNode, ctx: RichTextContext, key: number, className?: string): ReactNode {
  const src = str(node.attrs?.src);
  if (!src || !/^https?:\/\//i.test(src)) return null;
  const alt = str(node.attrs?.alt) ?? ctx.fallbackAlt;
  return (
    // Muharrir rasmida o'lcham variantlari yo'q (faqat asl fayl) — next/image optimizatori MinIO'dan olmaydi.
    // Sahifa chizilgandan keyin yuklanadi — asosiy rasm (LCP) bilan tarmoqni bo'lishmaydi
    <DeferredMedia key={key}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        width={num(node.attrs?.width)}
        height={num(node.attrs?.height)}
        loading="lazy"
        decoding="async"
        className={className}
      />
    </DeferredMedia>
  );
}

function renderTable(node: EditorNode, ctx: RichTextContext, key: number): ReactNode {
  const rows = node.content?.filter((row) => row.type === 'tableRow') ?? [];
  if (!rows.length) return null;
  const first = rows[0];
  const firstCells = first?.content ?? [];
  const headerRow = firstCells.length > 0 && firstCells.every((cell) => cell.type === 'tableHeader');
  const body = headerRow ? rows.slice(1) : rows;

  const cell = (cellNode: EditorNode, index: number, inHead: boolean) => {
    const Tag = cellNode.type === 'tableHeader' ? 'th' : 'td';
    return (
      <Tag
        key={index}
        colSpan={num(cellNode.attrs?.colspan)}
        rowSpan={num(cellNode.attrs?.rowspan)}
        scope={Tag === 'th' ? (inHead ? 'col' : 'row') : undefined}
        className={cn('px-3 py-2.5 text-left align-top md:px-4 md:py-3', Tag === 'th' && 'font-semibold text-ink')}
      >
        {/* Uzun matnli katak jadvalni cheksiz kengaytirmaydi — 18rem dan keyin qatorga bo'linadi */}
        <div className="max-w-72 [&>*]:mt-0">{children(cellNode, ctx)}</div>
      </Tag>
    );
  };

  return (
    // Faqat jadval suriladi (o'lchamlar jadvali telefonda), sahifa yon tomonga siljimaydi
    <div
      key={key}
      className="relative mt-4 overflow-x-auto overscroll-x-contain rounded-field border border-line md:rounded-[14px]"
    >
      <table className="w-max min-w-full border-collapse text-sm leading-5 text-ink md:text-[15px] md:leading-[22px]">
        {headerRow && first && (
          <thead className="bg-surface">
            <tr>{first.content?.map((cellNode, index) => cell(cellNode, index, true))}</tr>
          </thead>
        )}
        <tbody>
          {body.map((row, index) => (
            <tr key={index} className={cn((headerRow || index > 0) && 'border-t border-line')}>
              {row.content?.map((cellNode, cellIndex) => cell(cellNode, cellIndex, false))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const BUTTON_ICON = { telegram: TelegramIcon, phone: PhoneIcon, whatsapp: WhatsappIcon } as const;
const BUTTON_ALIGN: Record<string, string> = { left: 'justify-start', center: 'justify-center', right: 'justify-end' };

function renderButton(node: EditorNode, ctx: RichTextContext, key: number): ReactNode {
  const link = safeHref(node.attrs?.href, ctx.locale);
  const text = str(node.attrs?.text);
  if (!link || !text) return null;
  const kind = str(node.attrs?.kind) ?? 'link';
  const Icon = kind in BUTTON_ICON ? BUTTON_ICON[kind as keyof typeof BUTTON_ICON] : null;
  const className =
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-btn-sm border border-field bg-white px-5 py-2 text-center text-sm font-semibold text-ink no-underline transition-colors duration-150 hover:bg-surface hover:text-ink max-sm:w-full';
  const content = (
    <>
      {Icon && <Icon size={18} className="shrink-0" />}
      {text}
    </>
  );
  let button: ReactNode;
  if (Icon) {
    // Telegram, qo'ng'iroq, WhatsApp — Meta «Contact» hodisasi bilan
    button = (
      <ContactLink href={link.href} className={className}>
        {content}
      </ContactLink>
    );
  } else if (link.internal) {
    button = (
      <Link href={link.href} className={className}>
        {content}
      </Link>
    );
  } else {
    button = (
      <a href={link.href} target="_blank" rel="noopener noreferrer" className={className}>
        {content}
      </a>
    );
  }
  return (
    <div key={key} className={cn('mt-4 flex', BUTTON_ALIGN[str(node.attrs?.align) ?? ''] ?? 'justify-start')}>
      {button}
    </div>
  );
}

/** Blok tugunlari. FE-12 yangi tugunni shu yerga qo'shadi. */
const BLOCKS: Record<string, Render> = {
  paragraph: (node, ctx, key) => (
    <p key={key} className={cn('mt-3 min-h-[1lh] break-words', align(node))}>
      {children(node, ctx)}
    </p>
  ),
  heading: (node, ctx, key) => {
    const raw = num(node.attrs?.level) ?? 2;
    const level = Math.min(4, Math.max(2, raw)) as 2 | 3 | 4;
    const Tag = HEADING_TAG[level];
    return (
      <Tag key={key} className={cn(HEADING_CLASS[level], 'break-words', align(node))}>
        {children(node, ctx)}
      </Tag>
    );
  },
  bulletList: (node, ctx, key) => (
    <ul key={key} className="mt-3 flex list-disc flex-col gap-1.5 pl-5 md:pl-[22px]">
      {children(node, ctx)}
    </ul>
  ),
  orderedList: (node, ctx, key) => {
    const type = str(node.attrs?.type);
    return (
      <ol
        key={key}
        start={num(node.attrs?.start)}
        type={type && ['1', 'a', 'A', 'i', 'I'].includes(type) ? (type as '1' | 'a' | 'A' | 'i' | 'I') : undefined}
        className="mt-3 flex list-decimal flex-col gap-1.5 pl-5 md:pl-[22px]"
      >
        {children(node, ctx)}
      </ol>
    );
  },
  listItem: (node, ctx, key) => (
    <li key={key} className="pl-0.5 [&>:first-child]:mt-0 [&>p]:mt-1">
      {children(node, ctx)}
    </li>
  ),
  blockquote: (node, ctx, key) => (
    <blockquote key={key} className="mt-4 border-l-4 border-line pl-4 text-ink-2 italic [&>:first-child]:mt-0">
      {children(node, ctx)}
    </blockquote>
  ),
  horizontalRule: (_node, _ctx, key) => <hr key={key} className="mt-5 border-line" />,
  callout: (node, ctx, key) => {
    const style = CALLOUT[str(node.attrs?.variant) ?? ''] ?? CALLOUT.info!;
    return (
      <div
        key={key}
        className={cn(
          'mt-4 flex gap-2.5 rounded-field p-3.5 text-sm leading-[21px] text-ink md:mt-5 md:gap-3 md:rounded-[14px] md:px-[18px] md:py-4 md:text-base md:leading-6',
          style.box,
        )}
      >
        <InfoCircleIcon size={20} className={cn('mt-px shrink-0', style.icon)} />
        <div className="min-w-0 flex-1 [&>:first-child]:mt-0">{children(node, ctx)}</div>
      </div>
    );
  },
  // Savol-javob: brauzerning o'z <details> i — JS siz ham, klaviaturada ham ochiladi
  details: (node, ctx, key) => {
    const summary = node.content?.find((child) => child.type === 'detailsSummary');
    const content = node.content?.find((child) => child.type === 'detailsContent');
    return (
      <details
        key={key}
        open={node.attrs?.open === true}
        className="group mt-3 border-b border-line-soft [details+&]:mt-0"
      >
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-[15px] leading-[22px] font-semibold text-ink md:min-h-14 md:py-3.5 md:text-base [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 break-words">{summary ? children(summary, ctx) : null}</span>
          <ChevronDownIcon size={18} className="shrink-0 transition-transform duration-150 group-open:rotate-180" />
        </summary>
        <div className="pb-3.5 text-sm leading-[22px] text-ink-2 md:pb-4 md:text-[15px] md:leading-6 [&>:first-child]:mt-0">
          {content ? children(content, ctx) : null}
        </div>
      </details>
    );
  },
  table: renderTable,
  image: (node, ctx, key) => {
    const caption = str(node.attrs?.caption);
    const position = str(node.attrs?.align);
    return (
      <figure
        key={key}
        className={cn('mt-4 w-fit max-w-full', position === 'center' && 'mx-auto', position === 'right' && 'ml-auto')}
      >
        {renderImage(node, ctx, 0, 'h-auto max-w-full rounded-field')}
        {caption && <figcaption className="mt-2 text-caption text-muted">{caption}</figcaption>}
      </figure>
    );
  },
  gallery: (node, ctx, key) => {
    const images = node.content?.filter((child) => child.type === 'image') ?? [];
    if (!images.length) return null;
    return (
      <div
        key={key}
        className={cn(
          'mt-4 grid grid-cols-2 gap-2 md:gap-3',
          // 3 ta — bitta qatorda (mobilda 2+1 bo'lib qolmasin), 4 ta — mobilda 2×2
          images.length === 3 && 'grid-cols-3',
          images.length === 4 && 'md:grid-cols-4',
        )}
      >
        {images.map((image, index) =>
          renderImage(image, ctx, index, 'aspect-square size-full rounded-field object-cover'),
        )}
      </div>
    );
  },
  youtube: (node, ctx, key) => {
    const video = parseVideo(str(node.attrs?.src));
    if (video?.kind !== 'youtube') return null;
    const start = num(node.attrs?.start);
    return (
      <VideoEmbed
        key={key}
        video={start ? { ...video, start } : video}
        title={ctx.fallbackAlt}
        playLabel={ctx.playLabel}
        className="mt-4 aspect-video w-full rounded-field"
      />
    );
  },
  video: (node, ctx, key) => {
    const src = str(node.attrs?.src);
    if (!src || !HTTP_URL.test(src)) return null;
    const poster = str(node.attrs?.poster);
    return (
      <VideoEmbed
        key={key}
        video={{ kind: 'file', src, ...(poster && HTTP_URL.test(poster) ? { poster } : {}) }}
        title={ctx.fallbackAlt}
        playLabel={ctx.playLabel}
        className="mt-4 aspect-video w-full rounded-field"
      />
    );
  },
  button: renderButton,
  // Umumiy blok (shablon) — ichidagi matn oddiy bloklar kabi
  sharedBlock: (node, ctx, key) => (
    <div key={key} className="[&>:first-child]:mt-0">
      {children(node, ctx)}
    </div>
  ),
  text: renderText,
  hardBreak: (_node, _ctx, key) => <br key={key} />,
};

export function renderNode(node: EditorNode, ctx: RichTextContext, key: number): ReactNode {
  const render = BLOCKS[node.type];
  if (render) return render(node, ctx, key);
  // Noma'lum tugun: ichidagi matn yo'qolmaydi
  return node.content?.length ? <div key={key}>{children(node, ctx)}</div> : null;
}

/** Matnsiz ham ko'rinadigan bloklar */
const MEDIA_NODES = new Set(['image', 'gallery', 'youtube', 'video', 'button']);

function isVisible(node: EditorNode): boolean {
  if (node.type === 'text') return Boolean(node.text?.trim());
  return MEDIA_NODES.has(node.type) || (node.content?.some(isVisible) ?? false);
}

/** Hujjatda ko'rinadigan narsa bormi: bo'sh paragraflar yoki bo'sh jadval — bo'lim chiqmaydi */
export function hasContent(doc: EditorDoc | null | undefined): doc is EditorDoc {
  return Boolean(doc?.content?.some(isVisible));
}

/**
 * Muharrir hujjati. Matn o'lchami konteynerdan meros: tavsif — 15/24 (desktop 16/26), eslatma va jadval — o'zi.
 */
export function RichText({ doc, className, ...ctx }: { doc: EditorDoc; className?: string } & RichTextContext) {
  return (
    <div
      className={cn('text-[15px] leading-6 text-ink-2 md:text-base md:leading-[26px] [&>:first-child]:mt-0', className)}
    >
      {doc.content?.map((node, index) => renderNode(node, ctx, index))}
    </div>
  );
}
