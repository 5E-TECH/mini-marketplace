import Link from 'next/link';
import { Fragment, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { ChevronDownIcon, InfoIcon, InstagramIcon, PhoneIcon, TelegramIcon, WhatsappIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { buttonClass } from '@/components/ui/Button';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { MessageKey, Translate } from '@/i18n/translator';
import type { EditorMark, EditorNode } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { parseVideo, type ProductVideo } from '@/lib/product';

/*
 * Muharrir (TipTap) hujjatini saytda chizish — docs/editor.md dagi hamma tugun.
 * Sayt matnni hech qachon xom HTML sifatida chiqarmaydi: har tugun o'z elementiga aylanadi, matnni React
 * ekranlaydi. API hujjatni allaqachon tozalagan, shunga qaramay havola, rang va manbalar shu yerda yana
 * tekshiriladi (noto'g'ri qiymat — oddiy matn yoki umuman chiqmaydi).
 *
 * Server komponenti: brauzerga JavaScript ketmaydi (savol-javob — `<details>`, tugmalar — oddiy havola).
 * Shuning uchun 20 sahifalik oferta ham tez ochiladi.
 *
 * Ikki ko'rinish: `page` — statik sahifalar (FE-11), `product` — mahsulot tavsifi va «To'lov va yetkazish»
 * (FE-07, `components/product/ProductRichText`; pastda `RichTextProps`).
 */

type Attrs = Record<string, unknown>;

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const int = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;

const COLOR = /^#[0-9a-f]{6}$/i;
const color = (value: unknown): string | null => (typeof value === 'string' && COLOR.test(value) ? value : null);

/** Havola: https/http, sayt yo'li (`/…` — til bilan), `tel:`, `mailto:`. Qolgani (`javascript:`, `//…`) — null */
export function safeHref(value: unknown, locale: Locale): { href: string; external: boolean } | null {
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
  if (href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\')) {
    // Sayt yo'li tilsiz yoziladi (`/catalog`) — joriy til qo'shiladi; tilli bo'lsa o'zgarmaydi
    return { href: /^\/(?:uz|ru)(?:[/?#]|$)/.test(href) ? href : localePath(locale, href), external: false };
  }
  return null;
}

/** Sayt ichidagi yo'l (`/uz/…`) — `next/link` bilan (sahifa qayta yuklanmaydi); `tel:`, `mailto:` — oddiy havola */
const isSitePath = (href: string) => href.startsWith('/');

const ALIGN: Record<string, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
  justify: 'text-justify',
};
const align = (attrs: Attrs | undefined) => ALIGN[String(attrs?.textAlign)] ?? null;

const CALLOUT: Record<string, string> = {
  info: 'bg-surface text-ink [&>svg]:text-brand',
  success: 'bg-ok-soft text-ink [&>svg]:text-ok',
  warning: 'bg-warn-soft text-ink [&>svg]:text-warn-ink',
  danger: 'bg-sale-soft text-ink [&>svg]:text-sale',
};

const LIST_STYLE: Record<string, string> = {
  '1': 'list-decimal',
  a: 'list-[lower-alpha]',
  A: 'list-[upper-alpha]',
  i: 'list-[lower-roman]',
  I: 'list-[upper-roman]',
};

/**
 * Mahsulot tavsifidagi client komponentlar — `components/product/ProductRichText` beradi. Bu yerda import
 * qilinmaydi: aks holda ular statik sahifalar JS'iga ham tushadi (chizilmasa ham).
 */
export interface ProductMedia {
  VideoEmbed: ComponentType<{ video: ProductVideo; title: string; playLabel: string; className?: string }>;
  DeferredMedia: ComponentType<{ children: ReactNode }>;
}

interface Ctx {
  locale: Locale;
  t: Translate;
  /** Mahsulot sahifasi (`variant="product"`) — uning client komponentlari; statik sahifada null */
  product: ProductMedia | null;
  /** Alt-matnsiz rasm va video sarlavhasi uchun (mahsulot nomi) */
  fallbackAlt: string | null;
}

/* ---------- Matn va belgilar ---------- */

function applyMark(mark: EditorMark, child: ReactNode, ctx: Ctx): ReactNode {
  switch (mark.type) {
    case 'bold':
      return <strong className="font-semibold text-ink">{child}</strong>;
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
        <mark
          className="rounded-xs bg-warn-soft px-0.5 text-inherit"
          style={value ? { backgroundColor: value } : undefined}
        >
          {child}
        </mark>
      );
    }
    case 'link': {
      const link = safeHref(mark.attrs?.href, ctx.locale);
      if (!link) return child;
      const className = 'font-medium text-brand underline underline-offset-[3px] hover:text-ink';
      if (isSitePath(link.href) && mark.attrs?.target !== '_blank') {
        return (
          <Link href={link.href} className={className}>
            {child}
          </Link>
        );
      }
      const newTab = link.external || mark.attrs?.target === '_blank';
      return (
        <a
          href={link.href}
          target={newTab ? '_blank' : undefined}
          rel={newTab ? 'noopener noreferrer' : undefined}
          className={className}
        >
          {child}
        </a>
      );
    }
    default:
      return child;
  }
}

function inline(node: EditorNode, ctx: Ctx): ReactNode {
  if (node.type === 'hardBreak') return <br />;
  if (node.type !== 'text' || !node.text) return null;
  // Havola eng tashqarida: qalin yoki rangli matn ichidagi havola ham bitta <a> bo'lib chiziladi
  const marks = [...(node.marks ?? [])].sort((a, b) => Number(a.type === 'link') - Number(b.type === 'link'));
  return marks.reduce<ReactNode>((child, mark) => applyMark(mark, child, ctx), node.text);
}

function Inline({ nodes, ctx }: { nodes: EditorNode[] | undefined; ctx: Ctx }) {
  if (!nodes?.length) return null;
  return nodes.map((node, index) => <Fragment key={index}>{inline(node, ctx)}</Fragment>);
}

/* ---------- Bloklar ---------- */

function Blocks({ nodes, ctx }: { nodes: EditorNode[] | undefined; ctx: Ctx }) {
  if (!nodes?.length) return null;
  return nodes.map((node, index) => <Block key={index} node={node} ctx={ctx} />);
}

function hasText(nodes: EditorNode[] | undefined): boolean {
  return !!nodes?.some((node) => (node.type === 'text' && !!node.text?.trim()) || hasText(node.content));
}

/**
 * Sarlavha tegi: statik sahifada muharrirdagidek (h1 — sahifa nomi), mahsulotda bir daraja pastda (sahifada
 * «Tavsif» bo'lim sarlavhasi — h2, muharrirning H2 si — h3). Ko'rinishi muharrirdagi darajaga qarab.
 */
const HEADING_TAG = {
  page: { 2: 'h2', 3: 'h3', 4: 'h4' },
  product: { 2: 'h3', 3: 'h4', 4: 'h5' },
} as const;

function Block({ node, ctx }: { node: EditorNode; ctx: Ctx }): ReactNode {
  const attrs = node.attrs ?? {};
  switch (node.type) {
    case 'paragraph':
      // Bo'sh paragraf — admin qo'ygan bo'sh qator: joy egallaydi, lekin ekran o'quvchiga ko'rinmaydi
      if (!node.content?.length) return <p aria-hidden="true" className="min-h-6" />;
      return (
        <p className={cn(align(attrs))}>
          <Inline nodes={node.content} ctx={ctx} />
        </p>
      );

    case 'heading': {
      const level = (int(attrs.level, 2, 4) ?? 2) as 2 | 3 | 4;
      const Tag = HEADING_TAG[ctx.product ? 'product' : 'page'][level];
      const size = {
        2: 'mt-3 text-h2 md:text-2xl md:leading-[30px]',
        3: 'mt-2 text-h3 md:text-lg md:leading-[26px]',
        4: 'mt-1 text-body font-bold md:text-base',
      }[level];
      return (
        <Tag className={cn('font-display font-extrabold text-ink first:mt-0', size, align(attrs))}>
          <Inline nodes={node.content} ctx={ctx} />
        </Tag>
      );
    }

    case 'bulletList':
      return (
        <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted">
          <Blocks nodes={node.content} ctx={ctx} />
        </ul>
      );

    case 'orderedList': {
      const type = String(attrs.type);
      const start = int(attrs.start, 0, 1_000_000);
      return (
        // Tailwind preflight ro'yxat belgisini o'chiradi — turi class bilan qaytariladi (`type` atributi ekran o'quvchi uchun)
        <ol
          type={type in LIST_STYLE ? (type as '1' | 'a' | 'A' | 'i' | 'I') : undefined}
          start={start !== null && start !== 1 ? start : undefined}
          className={cn('flex flex-col gap-2 pl-[22px] marker:text-muted', LIST_STYLE[type] ?? 'list-decimal')}
        >
          <Blocks nodes={node.content} ctx={ctx} />
        </ol>
      );
    }

    case 'listItem':
      return (
        <li className="pl-0.5 [&>*+*]:mt-1.5">
          <Blocks nodes={node.content} ctx={ctx} />
        </li>
      );

    case 'blockquote':
      return (
        <blockquote className="flex flex-col gap-3 border-l-[3px] border-brand pl-4 text-ink">
          <Blocks nodes={node.content} ctx={ctx} />
        </blockquote>
      );

    case 'horizontalRule':
      return <hr className="my-1 border-line-soft" />;

    case 'callout': {
      const variant = CALLOUT[String(attrs.variant)] ?? CALLOUT.info;
      return (
        <div
          className={cn(
            'flex gap-2.5 rounded-field p-3.5 text-sm leading-[21px] md:gap-3 md:px-4 md:text-[15px] md:leading-[23px]',
            variant,
          )}
        >
          <InfoIcon size={20} className="mt-px shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Blocks nodes={node.content} ctx={ctx} />
          </div>
        </div>
      );
    }

    case 'details': {
      const summary = node.content?.find((child) => child.type === 'detailsSummary');
      const body = node.content?.find((child) => child.type === 'detailsContent');
      return (
        <details open={attrs.open === true} className="group border-b border-line-soft">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-body font-semibold text-ink md:min-h-14 md:gap-4 md:text-base [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">
              <Inline nodes={summary?.content} ctx={ctx} />
            </span>
            <ChevronDownIcon
              size={18}
              strokeWidth={2}
              className="shrink-0 transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="flex flex-col gap-3 pb-3.5 text-sm leading-[22px] md:max-w-[680px] md:pb-4 md:text-[15px] md:leading-6">
            <Blocks nodes={body?.content} ctx={ctx} />
          </div>
        </details>
      );
    }

    case 'table':
      return <Table node={node} ctx={ctx} />;

    case 'image':
      return <Figure attrs={attrs} ctx={ctx} />;

    case 'gallery': {
      const images = (node.content ?? []).filter((child) => child.type === 'image').slice(0, 4);
      if (!images.length) return null;
      return (
        <div
          className={cn(
            'grid gap-2 md:gap-3',
            images.length === 3 ? 'grid-cols-3' : 'grid-cols-2',
            // Mahsulotda 4 ta rasm desktopda bir qatorda (mobilda 2×2)
            ctx.product && images.length === 4 && 'md:grid-cols-4',
          )}
        >
          {images.map((image, index) => (
            <Figure key={index} attrs={image.attrs ?? {}} ctx={ctx} inGallery />
          ))}
        </div>
      );
    }

    case 'youtube':
      return <YouTube attrs={attrs} ctx={ctx} />;

    case 'instagram': {
      const href = safeHref(attrs.src, ctx.locale);
      if (!href?.external || !/^https:\/\/www\.instagram\.com\//.test(href.href)) return null;
      return (
        <a
          href={href.href}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass({ variant: 'secondary', size: 'md' }, 'self-start')}
        >
          <InstagramIcon size={18} strokeWidth={1.8} />
          Instagram
        </a>
      );
    }

    case 'video': {
      const src = safeHref(attrs.src, ctx.locale);
      if (!src?.external) return null;
      const poster = safeHref(attrs.poster, ctx.locale);
      const posterHref = poster?.external ? poster.href : undefined;
      if (ctx.product) {
        // Mahsulotda — o'z pleyeri, oldindan yuklanmaydi (`preload="none"`)
        const { VideoEmbed } = ctx.product;
        return (
          <VideoEmbed
            video={{ kind: 'file', src: src.href, ...(posterHref ? { poster: posterHref } : {}) }}
            title={ctx.fallbackAlt ?? ctx.t('staticPage.youtube')}
            playLabel={ctx.t('product.playVideo')}
            className="aspect-video w-full rounded-card"
          />
        );
      }
      return (
        // O'zi boshlanmaydi, faqat bosilganda yuklanadi. Subtitr fayli muharrir sxemasida yo'q (docs/editor.md)
        // oxlint-disable-next-line jsx-a11y/media-has-caption
        <video
          src={src.href}
          poster={posterHref}
          controls
          playsInline
          preload="metadata"
          className="aspect-video w-full rounded-card bg-ink"
        />
      );
    }

    case 'button':
      return <EditorButton attrs={attrs} ctx={ctx} />;

    case 'sharedBlock':
    case 'detailsContent':
      return <Blocks nodes={node.content} ctx={ctx} />;

    default:
      // Noma'lum tugun: ichida matn bo'lsa — paragraf sifatida, aks holda chiqmaydi
      if (node.content?.some((child) => child.type === 'text')) {
        return (
          <p>
            <Inline nodes={node.content} ctx={ctx} />
          </p>
        );
      }
      return hasText(node.content) ? <Blocks nodes={node.content} ctx={ctx} /> : null;
  }
}

/* ---------- Jadval: mobilda gorizontal suriladi, sahifa emas ---------- */

function Table({ node, ctx }: { node: EditorNode; ctx: Ctx }) {
  const rows = (node.content ?? []).filter((row) => row.type === 'tableRow');
  if (!rows.length) return null;
  // Birinchi qator to'liq sarlavha kataklaridan iborat bo'lsa — <thead> (ekran o'quvchi ustun nomlarini o'qiydi)
  const first = rows[0];
  const firstCells = first?.content ?? [];
  const headerRow = firstCells.length > 0 && firstCells.every((cell) => cell.type === 'tableHeader');

  const renderRow = (row: EditorNode, rowIndex: number) => (
    <tr key={rowIndex} className={cn(rowIndex > 0 && 'border-t border-line')}>
      {(row.content ?? []).map((cell, cellIndex) => {
        const header = cell.type === 'tableHeader';
        const Tag = header ? 'th' : 'td';
        const attrs = cell.attrs ?? {};
        const widths = Array.isArray(attrs.colwidth) ? attrs.colwidth.filter((w) => int(w, 20, 2000) !== null) : [];
        const width = widths.length ? (widths as number[]).reduce((sum, w) => sum + w, 0) : null;
        return (
          <Tag
            key={cellIndex}
            colSpan={int(attrs.colspan, 2, 50) ?? undefined}
            rowSpan={int(attrs.rowspan, 2, 200) ?? undefined}
            scope={header ? (rowIndex === 0 ? 'col' : 'row') : undefined}
            style={width ? ({ minWidth: width } satisfies CSSProperties) : undefined}
            className={cn(
              'min-w-24 px-3 py-2.5 text-left align-top [&+*]:border-l [&+*]:border-line [&>*+*]:mt-2',
              header ? 'bg-surface font-semibold text-ink' : null,
            )}
          >
            {ctx.product ? (
              // Mahsulot jadvali (o'lchamlar) o'z eniga qarab kengayadi, uzun matnli katak 18rem dan keyin qatorga bo'linadi
              <div className="max-w-72 [&>*+*]:mt-2">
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

  return (
    <div
      // Suriladigan hudud klaviatura bilan ham suriladi (axe: scrollable-region-focusable) — nomli hudud
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      role="region"
      aria-label={ctx.t('staticPage.table')}
      className="relative overflow-x-auto overscroll-x-contain rounded-field border border-line"
    >
      <table className={cn(ctx.product ? 'w-max min-w-full' : 'w-full', 'border-collapse text-sm leading-5')}>
        {headerRow && first && <thead>{renderRow(first, 0)}</thead>}
        <tbody>{rows.map((row, rowIndex) => (headerRow && rowIndex === 0 ? null : renderRow(row, rowIndex)))}</tbody>
      </table>
    </div>
  );
}

/* ---------- Rasm, video, tugma ---------- */

const IMAGE_ALIGN: Record<string, string> = { left: 'mr-auto', center: 'mx-auto', right: 'ml-auto' };

function Figure({ attrs, ctx, inGallery }: { attrs: Attrs; ctx: Ctx; inGallery?: boolean }) {
  const src = str(attrs.src);
  if (!src || !/^https?:\/\//i.test(src)) return null;
  const width = int(attrs.width, 1, 10_000);
  const height = int(attrs.height, 1, 10_000);
  const caption = str(attrs.caption);
  const image = (
    // Matn ichidagi rasm: o'lchami admin bergandek, ekranga sig'adi; birinchi ekrandan pastda — lazy
    // oxlint-disable-next-line nextjs/no-img-element
    <img
      src={src}
      alt={str(attrs.alt) ?? caption ?? ctx.fallbackAlt ?? ''}
      title={str(attrs.title) ?? undefined}
      width={width ?? undefined}
      height={height ?? undefined}
      loading="lazy"
      decoding="async"
      className={cn('h-auto max-w-full rounded-card bg-placeholder', inGallery && 'aspect-square w-full object-cover')}
    />
  );
  return (
    <figure className={cn('m-0 flex flex-col gap-1.5', inGallery ? null : IMAGE_ALIGN[String(attrs.align)])}>
      {/* Mahsulotda — sahifa chizilgandan keyin (asosiy rasm — LCP — bilan tarmoqni bo'lishmaydi), JS siz <noscript> */}
      {ctx.product ? <ctx.product.DeferredMedia>{image}</ctx.product.DeferredMedia> : image}
      {caption && <figcaption className="text-caption text-muted">{caption}</figcaption>}
    </figure>
  );
}

function YouTube({ attrs, ctx }: { attrs: Attrs; ctx: Ctx }) {
  // watch?v=, youtu.be, shorts, embed, live; ID qat'iy tekshiriladi
  const video = parseVideo(str(attrs.src));
  if (video?.kind !== 'youtube') return null;
  const start = int(attrs.start, 1, 86_400) ?? (video.start || null);
  if (ctx.product) {
    // Mahsulotda avval muqova, bosilganda pleyer (YouTube skriptlari sahifa bilan yuklanmaydi)
    const { VideoEmbed } = ctx.product;
    return (
      <VideoEmbed
        video={{ ...video, start: start ?? 0 }}
        title={ctx.fallbackAlt ?? ctx.t('staticPage.youtube')}
        playLabel={ctx.t('product.playVideo')}
        className="aspect-video w-full rounded-card"
      />
    );
  }
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${video.id}${start ? `?start=${start}` : ''}`}
      title={ctx.t('staticPage.youtube')}
      loading="lazy"
      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      referrerPolicy="strict-origin-when-cross-origin"
      className="aspect-video w-full rounded-card border-0 bg-ink"
    />
  );
}

/** Tugma matni bo'sh bo'lsa — standart (docs/editor.md) */
const BUTTON_TEXT: Record<string, MessageKey> = {
  telegram: 'contact.writeTelegram',
  phone: 'staticPage.callAction',
  whatsapp: 'staticPage.buttonWhatsapp',
  link: 'staticPage.buttonMore',
};
const BUTTON_ALIGN: Record<string, string> = { left: 'self-start', center: 'self-center', right: 'self-end' };

function EditorButton({ attrs, ctx }: { attrs: Attrs; ctx: Ctx }) {
  const kind = String(attrs.kind);
  const link = safeHref(attrs.href, ctx.locale);
  const defaultText = BUTTON_TEXT[kind];
  if (!link || !defaultText) return null;
  const text = str(attrs.text) ?? ctx.t(defaultText);
  const className = buttonClass(
    { variant: kind === 'link' ? 'outline' : 'primary', size: 'md' },
    cn(
      'max-w-full',
      BUTTON_ALIGN[String(attrs.align)] ?? 'self-start',
      // Mahsulot sahifasida telefonda to'liq kenglik (xarid tugmalari kabi)
      ctx.product && 'max-sm:w-full max-sm:self-stretch',
    ),
  );
  const icon =
    kind === 'telegram' ? (
      <TelegramIcon size={18} strokeWidth={1.8} />
    ) : kind === 'phone' ? (
      <PhoneIcon size={18} strokeWidth={1.8} />
    ) : kind === 'whatsapp' ? (
      <WhatsappIcon size={18} />
    ) : null;
  // Telefon, Telegram va WhatsApp — Meta «Contact» hodisasi bilan (README: faqat ContactLink orqali)
  if (kind !== 'link') {
    return (
      <ContactLink href={link.href} className={className}>
        {icon}
        <span className="truncate">{text}</span>
      </ContactLink>
    );
  }
  const content = <span className="truncate">{text}</span>;
  if (isSitePath(link.href)) {
    return (
      <Link href={link.href} className={className}>
        {content}
      </Link>
    );
  }
  return (
    <a
      href={link.href}
      target={link.external ? '_blank' : undefined}
      rel={link.external ? 'noopener noreferrer' : undefined}
      className={className}
    >
      {content}
    </a>
  );
}

/* ---------- Ildiz ---------- */

export interface RichTextBaseProps {
  /** Muharrir hujjati (`/site/pages/:slug` dagi `content`, mahsulot `description`); bo'sh bo'lsa — null */
  doc: EditorNode | null | undefined;
  locale: Locale;
  /** Matn sahifa tilidan boshqa tilda bo'lsa (ruscha yo'q — o'zbekcha): ekran o'quvchi to'g'ri talaffuz qiladi */
  lang?: Locale;
  className?: string;
  /** Alt-matnsiz rasm va video sarlavhasi uchun (mahsulot nomi) */
  fallbackAlt?: string;
}

/**
 * `page` (standart) — statik sahifa. `product` — mahsulot tavsifi va «To'lov va yetkazish» (FE-07): sarlavhalar bir
 * daraja pastda, YouTube va video bosilgandagina yuklanadi, rasmlar gidratsiyadan keyin (LCP), jadval kataklari
 * 18rem bilan, 4 rasmli galereya desktopda bir qatorda, tugmalar telefonda to'liq kenglikda.
 */
type RichTextProps = RichTextBaseProps &
  ({ variant?: 'page'; media?: never } | { variant: 'product'; media: ProductMedia });

/** Hujjatda ko'rinadigan narsa bormi (matn, rasm, video, tugma, chiziq) */
export function hasRichContent(doc: EditorNode | null | undefined): boolean {
  const visible = (node: EditorNode): boolean =>
    (node.type === 'text' && !!node.text?.trim()) ||
    ['image', 'youtube', 'instagram', 'video', 'button', 'horizontalRule'].includes(node.type) ||
    !!node.content?.some(visible);
  return !!doc && visible(doc);
}

export function RichText({ doc, locale, lang, className, variant, media, fallbackAlt }: RichTextProps) {
  if (!hasRichContent(doc)) return null;
  const product = variant === 'product' ? media : null;
  const ctx: Ctx = { locale, t: getT(locale), product, fallbackAlt: fallbackAlt ?? null };
  return (
    <div
      lang={lang && lang !== locale ? lang : undefined}
      className={cn(
        'flex min-w-0 flex-col gap-3.5 text-body break-words text-ink-2 md:text-base md:leading-[26px]',
        className,
      )}
    >
      <Blocks nodes={doc?.content} ctx={ctx} />
    </div>
  );
}
