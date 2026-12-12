import Link from 'next/link';
import { Fragment, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { AlertIcon, ChevronDownIcon, InfoIcon, PhoneIcon, TelegramIcon, WhatsappIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { buttonClass } from '@/components/ui/Button';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { MessageKey, Translate } from '@/i18n/translator';
import type { EditorMark, EditorNode } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { parseVideo, type ProductVideo } from '@/lib/product';
import {
  INSTAGRAM_FRAME,
  INSTAGRAM_PADDING,
  instagramEmbedUrl,
  parseInstagram,
  pictureSources,
  srcsetWithOriginal,
  type EditorImage,
  type EmbedVideo,
} from './media';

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
 * (FE-07, FE-12; `components/product/ProductRichText`; pastda `RichTextProps`).
 */

type Attrs = Record<string, unknown>;

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const int = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;

/**
 * Ro'yxatdan (`ALIGN`, `CALLOUT`, …) faqat o'zining kaliti: `constructor`, `toString` kabi qiymatlar
 * `Object.prototype` ga yetib, sahifani yiqitmasin yoki klass nomiga funksiya matni tushmasin
 */
const pick = <T,>(table: Record<string, T>, key: unknown): T | undefined =>
  typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;

/**
 * Rasm o'lchami — API qabul qiladigan shakllar (sanitize-doc `dimension`): son yoki «300px» — px, «50%» — foiz.
 * px butun songa yaxlitlanadi.
 */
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

/** Rasm, video fayl va muqova manzili: faqat http(s) (API o'z xotiramizdagi faylga o'giradi) */
const mediaUrl = (value: unknown): string | null => {
  const link = safeHref(value, 'uz');
  return link?.external ? link.href : null;
};

/**
 * Xavfli tugunlar — ichidagi matni bilan birga tashlanadi (API `DANGEROUS_NODES` bilan bir xil). API ularni saqlamaydi;
 * bu — eski yoki qo'lda yozilgan yozuv uchun ikkinchi himoya (noma'lum tugunning matni esa saqlanadi).
 */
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
  'template',
  'svg',
  'math',
  'form',
  'input',
  'textarea',
  'select',
  'link',
  'meta',
  'base',
]);

/** Sayt ichidagi yo'l (`/uz/…`) — `next/link` bilan (sahifa qayta yuklanmaydi); `tel:`, `mailto:` — oddiy havola */
const isSitePath = (href: string) => href.startsWith('/');

/** Admin qo'ygan qidiruv tizimi belgilari (docs/editor.md `link.rel`); `noopener` va `noreferrer` — o'zimiz */
const SEO_RELS = new Set(['nofollow', 'ugc', 'sponsored']);
const seoRel = (value: unknown): string[] =>
  typeof value === 'string' ? [...new Set(value.split(/\s+/).filter((token) => SEO_RELS.has(token)))] : [];

const ALIGN: Record<string, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
  justify: 'text-justify',
};
const align = (attrs: Attrs | undefined) => pick(ALIGN, attrs?.textAlign) ?? null;

const CALLOUT: Record<string, { className: string; Icon: typeof InfoIcon }> = {
  info: { className: 'bg-surface text-ink [&>svg]:text-brand', Icon: InfoIcon },
  success: { className: 'bg-ok-soft text-ink [&>svg]:text-ok', Icon: InfoIcon },
  warning: { className: 'bg-warn-soft text-ink [&>svg]:text-warn-ink', Icon: AlertIcon },
  danger: { className: 'bg-sale-soft text-ink [&>svg]:text-sale', Icon: AlertIcon },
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
  VideoEmbed: ComponentType<{
    video: EmbedVideo;
    title: string;
    playLabel: string;
    lazyPoster?: boolean;
    className?: string;
  }>;
  DeferredMedia: ComponentType<{ children: ReactNode }>;
  /** Rasm bosilsa — kattalashtirish oynasi (`rich-text/EditorZoom`) */
  Zoom: ComponentType<{
    images: EditorImage[];
    index: number;
    name: string;
    label: string;
    children: ReactNode;
    className?: string;
  }>;
}

interface Ctx {
  locale: Locale;
  t: Translate;
  /** Mahsulot sahifasi (`variant="product"`) — uning client komponentlari; statik sahifada null */
  product: ProductMedia | null;
  /** Alt-matnsiz rasm va video sarlavhasi uchun (mahsulot nomi) */
  fallbackAlt: string | null;
}

/* ---------- Ko'rinadigan narsa bormi ---------- */

/** Tugma: turi ma'lum va havolasi to'g'ri bo'lsa */
function buttonLink(attrs: Attrs, locale: Locale) {
  const kind = String(attrs.kind);
  const link = safeHref(attrs.href, locale);
  return link && pick(BUTTON_TEXT, kind) ? { kind, link } : null;
}

/**
 * Tugun saytda biror narsa ko'rsatadimi: matn, to'g'ri manbali rasm/video, to'g'ri tugma, chiziq. Noto'g'ri
 * manbali rasm yoki video chizilmaydi — shuning uchun ko'rinadigan hisoblanmaydi (bo'sh «Tavsif» bo'limi qolmaydi).
 */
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
      return parseVideo(str(attrs.src))?.kind === 'youtube';
    case 'instagram':
      return parseInstagram(attrs.src) !== null;
    case 'button':
      return buttonLink(attrs, 'uz') !== null;
    default:
      return !!node.content?.some(visible);
  }
}

/** Matnsiz paragraf (bo'sh qator yoki faqat qator ko'chirish) */
const isBlankParagraph = (node: EditorNode) => node.type === 'paragraph' && !visible(node);

/**
 * Boshidagi va oxiridagi bo'sh qatorlar tashlanadi — tavsif, eslatma yoki javob tepasida/ostida ortiqcha joy
 * qolmaydi. O'rtadagi bo'sh qator — admin qo'ygan oraliq, saqlanadi.
 */
function trimBlank(nodes: EditorNode[]): EditorNode[] {
  let start = 0;
  let end = nodes.length;
  while (start < end && isBlankParagraph(nodes[start] as EditorNode)) start++;
  while (end > start && isBlankParagraph(nodes[end - 1] as EditorNode)) end--;
  return start === 0 && end === nodes.length ? nodes : nodes.slice(start, end);
}

/* ---------- Matn va belgilar ---------- */

function applyMark(mark: EditorMark, child: ReactNode, ctx: Ctx, linked: boolean): ReactNode {
  switch (mark.type) {
    case 'bold':
      // Qalin matn — to'qroq (`text-ink`, asosiy matn `text-ink-2`); havola ichida — havola rangida
      return <strong className={linked ? 'font-semibold' : 'font-semibold text-ink'}>{child}</strong>;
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
      const seo = seoRel(mark.attrs?.rel);
      if (isSitePath(link.href) && mark.attrs?.target !== '_blank') {
        return (
          <Link href={link.href} rel={seo.length ? seo.join(' ') : undefined} className={className}>
            {child}
          </Link>
        );
      }
      const newTab = link.external || mark.attrs?.target === '_blank';
      const rel = [...(newTab ? ['noopener', 'noreferrer'] : []), ...seo].join(' ');
      return (
        <a href={link.href} target={newTab ? '_blank' : undefined} rel={rel || undefined} className={className}>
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
  // Natija marklar tartibiga bog'liq emas (API HTML importi `[bold, textStyle]`, TipTap `[textStyle, bold]` beradi)
  const marks = [...(node.marks ?? [])].sort((a, b) => markOrder(a) - markOrder(b));
  const linked = marks.some((mark) => mark.type === 'link' && safeHref(mark.attrs?.href, ctx.locale) !== null);
  return marks.reduce<ReactNode>((child, mark) => applyMark(mark, child, ctx, linked), node.text);
}

/**
 * Ichkaridan tashqariga: kursiv/tagi/ustidan chiziq (0) → rang va fon (1) → qalin (2) → havola (3).
 * Chiziq rangli `<span>` ichida — matn rangida chiziladi (`<u>` tashqarida bo'lsa chiziq asosiy matn rangida qolardi);
 * rang qalin matn ichida — `strong` ning `text-ink` i uni bosib ketmaydi; havola eng tashqarida — qalin yoki rangli
 * matn ichidagi havola ham bitta <a>.
 */
const MARK_ORDER: Record<string, number> = { textStyle: 1, highlight: 1, bold: 2, link: 3 };
const markOrder = (mark: EditorMark): number => pick(MARK_ORDER, mark.type) ?? 0;

function Inline({ nodes, ctx }: { nodes: EditorNode[] | undefined; ctx: Ctx }) {
  if (!nodes?.length) return null;
  return nodes.map((node, index) => <Fragment key={index}>{inline(node, ctx)}</Fragment>);
}

/* ---------- Bloklar ---------- */

function Blocks({ nodes, ctx }: { nodes: EditorNode[] | undefined; ctx: Ctx }) {
  if (!nodes?.length) return null;
  const blocks = trimBlank(nodes);
  const out: ReactNode[] = [];
  for (let index = 0; index < blocks.length; index++) {
    const node = blocks[index] as EditorNode;
    if (node.type === 'details' && blocks[index + 1]?.type === 'details') {
      // Ketma-ket savol-javoblar — bitta ro'yxat: oralig'i yo'q, faqat pastki chiziq (maket Product, MobileInfo).
      // Konteyner `gap` i ularning orasiga tushmasligi uchun bitta o'ramda
      const start = index;
      while (blocks[index + 1]?.type === 'details') index++;
      out.push(
        <div key={start} className="flex flex-col">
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

/**
 * Sarlavha tegi: statik sahifada muharrirdagidek (h1 — sahifa nomi), mahsulotda bir daraja pastda (sahifada
 * «Tavsif» bo'lim sarlavhasi — h2, muharrirning H2 si — h3). Ko'rinishi muharrirdagi darajaga qarab.
 */
const HEADING_TAG = {
  page: { 2: 'h2', 3: 'h3', 4: 'h4' },
  product: { 2: 'h3', 3: 'h4', 4: 'h5' },
} as const;

/**
 * Sarlavha o'lchami. Statik sahifa — sahifa bo'limlari (maket MobileInfo: 20/26, 800). Mahsulot — «Tavsif»
 * bo'limi ichida (maket Product/DesktopProduct: muharrir H2 = 17/24 → desktopda 20/28, 700).
 */
const HEADING_CLASS = {
  page: {
    base: 'font-display font-extrabold text-ink first:mt-0',
    2: 'mt-3 text-h2 md:text-2xl md:leading-[30px]',
    3: 'mt-2 text-h3 md:text-lg md:leading-[26px]',
    4: 'mt-1 text-body font-bold md:text-base',
  },
  // Sarlavhadan keyingi blokgacha 8 px (maket), umumiy oraliq 14 px — `-mb-1.5`
  product: {
    base: 'font-display font-bold text-ink first:mt-0 -mb-1.5',
    2: 'mt-1 text-h3 md:text-xl md:leading-7',
    3: 'mt-1 text-base leading-6 md:text-[17px]',
    4: 'text-body',
  },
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
      // Matnsiz sarlavha — ekran o'quvchida bo'sh sarlavha bo'lib qolmasin
      if (!visible(node)) return null;
      const level = (int(attrs.level, 2, 4) ?? 2) as 2 | 3 | 4;
      const variant = ctx.product ? 'product' : 'page';
      const Tag = HEADING_TAG[variant][level];
      return (
        <Tag className={cn(HEADING_CLASS[variant].base, HEADING_CLASS[variant][level], align(attrs))}>
          <Inline nodes={node.content} ctx={ctx} />
        </Tag>
      );
    }

    case 'bulletList':
      if (!visible(node)) return null;
      return (
        <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted">
          <Blocks nodes={node.content} ctx={ctx} />
        </ul>
      );

    case 'orderedList': {
      if (!visible(node)) return null;
      const type = String(attrs.type);
      const start = int(attrs.start, 0, 1_000_000);
      return (
        // Tailwind preflight ro'yxat belgisini o'chiradi — turi class bilan qaytariladi (`type` atributi ekran o'quvchi uchun)
        <ol
          type={pick(LIST_STYLE, type) ? (type as '1' | 'a' | 'A' | 'i' | 'I') : undefined}
          start={start !== null && start !== 1 ? start : undefined}
          className={cn('flex flex-col gap-2 pl-[22px] marker:text-muted', pick(LIST_STYLE, type) ?? 'list-decimal')}
        >
          {(node.content ?? []).map((item, index) =>
            item.type === 'listItem' && !visible(item) ? (
              // Raqamli ro'yxatda bo'sh band qoladi (muharrirdagidek raqami bilan) — keyingi bandlar raqami siljimaydi
              <li key={index} aria-hidden="true" className="min-h-6" />
            ) : (
              <Block key={index} node={item} ctx={ctx} />
            ),
          )}
        </ol>
      );
    }

    case 'listItem':
      // Bo'sh band (belgili ro'yxatda) — belgisi yolg'iz qolmasin
      if (!visible(node)) return null;
      return (
        <li className="pl-0.5 [&>*+*]:mt-1.5">
          <Blocks nodes={node.content} ctx={ctx} />
        </li>
      );

    case 'blockquote':
      if (!visible(node)) return null;
      return (
        <blockquote className="flex flex-col gap-3 border-l-[3px] border-brand pl-4 text-ink">
          <Blocks nodes={node.content} ctx={ctx} />
        </blockquote>
      );

    case 'horizontalRule':
      return <hr className="my-1 border-line-soft" />;

    case 'callout': {
      if (!visible(node)) return null;
      const variant = pick(CALLOUT, attrs.variant) ?? CALLOUT.info;
      if (!variant) return null;
      const { Icon } = variant;
      return (
        <div
          role="note"
          className={cn(
            'flex gap-2.5 rounded-field p-3.5 text-sm leading-[21px] md:gap-3 md:px-4 md:text-[15px] md:leading-[23px]',
            // Mahsulot desktopda (maket DesktopProduct): 16px 18px, radius 14, matn 16/24, ikonka 22
            ctx.product && 'md:rounded-card md:px-[18px] md:py-4 md:text-base md:leading-6',
            variant.className,
          )}
        >
          <Icon size={20} className={cn('mt-px shrink-0', ctx.product && 'md:size-[22px]')} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Blocks nodes={node.content} ctx={ctx} />
          </div>
        </div>
      );
    }

    case 'details': {
      if (!visible(node)) return null;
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
      if (!visible(node)) return null;
      return <Table node={node} ctx={ctx} />;

    case 'image': {
      const image = editorImage(attrs, ctx);
      return image ? <Figure image={image} attrs={attrs} group={[image]} index={0} ctx={ctx} /> : null;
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
      if (ctx.product) {
        // Mahsulotda — o'z pleyeri, oldindan yuklanmaydi (`preload="none"`), fayl o'chirilgan bo'lsa — xabar.
        // Muqova ham sahifa bilan yuklanmaydi (`lazyPoster`) — asosiy rasm (LCP) bilan tarmoqni bo'lishmaydi
        const { VideoEmbed } = ctx.product;
        const video: ProductVideo = { kind: 'file', src, ...(poster ? { poster } : {}) };
        return (
          <VideoEmbed
            video={video}
            title={ctx.fallbackAlt ?? ctx.t('staticPage.youtube')}
            playLabel={ctx.t('product.playVideo')}
            lazyPoster
            className="aspect-video w-full rounded-card"
          />
        );
      }
      return (
        // O'zi boshlanmaydi, faqat bosilganda yuklanadi. Subtitr fayli muharrir sxemasida yo'q (docs/editor.md)
        // oxlint-disable-next-line jsx-a11y/media-has-caption
        <video
          src={src}
          poster={poster}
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
      if (DANGEROUS.has(node.type)) return null;
      // Noma'lum tugun: ichida matn bo'lsa — paragraf sifatida, aks holda chiqmaydi
      if (node.content?.some((child) => child.type === 'text')) {
        return (
          <p>
            <Inline nodes={node.content} ctx={ctx} />
          </p>
        );
      }
      return visible(node) ? <Blocks nodes={node.content} ctx={ctx} /> : null;
  }
}

/* ---------- Jadval: mobilda gorizontal suriladi, sahifa emas ---------- */

function Table({ node, ctx }: { node: EditorNode; ctx: Ctx }) {
  const rows = (node.content ?? []).filter((row) => row.type === 'tableRow');
  if (!rows.length) return null;
  const first = rows[0];
  const firstCells = first?.content ?? [];
  // Birinchi qator to'liq sarlavha kataklaridan iborat bo'lsa — <thead> (ekran o'quvchi ustun nomlarini o'qiydi).
  // Undagi katak pastga birlashgan bo'lsa (rowspan) — yo'q: birlashma <thead> dan <tbody> ga o'tolmaydi, kesilib qolardi
  const headerRow =
    firstCells.length > 0 &&
    firstCells.every((cell) => cell.type === 'tableHeader' && (int(cell.attrs?.rowspan, 2, 200) ?? 1) === 1);

  const renderRow = (row: EditorNode, rowIndex: number) => {
    // Faqat sarlavha kataklaridan iborat qator — ustun nomlari (ikki qavatli sarlavhaning ikkinchi qatori ham,
    // u rowspan tufayli <thead> da bo'lmasa ham); ma'lumot kataklari bilan aralash qatordagi sarlavha — qator nomi
    const headerOnly = (row.content ?? []).every((cell) => cell.type === 'tableHeader');
    return renderCells(row, rowIndex, headerOnly ? 'col' : 'row');
  };
  const renderCells = (row: EditorNode, rowIndex: number, headerScope: 'col' | 'row') => (
    <tr key={rowIndex}>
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
            scope={header ? headerScope : undefined}
            style={width ? ({ minWidth: width } satisfies CSSProperties) : undefined}
            className={cn(
              // Faqat qatorlar orasida chiziq, tik chiziq yo'q (maket Product, DesktopProduct, MobileInfo). Chiziq
              // `<tr>` da emas, har katakda: pastga birlashgan katak (rowspan) ustidan chiziq o'tmaydi. Birinchi
              // qatordagisi `border-hidden` bilan yashirinadi — tashqi chegara o'ramda
              'min-w-24 border-t border-line px-3 py-2.5 text-left align-top [&>*+*]:mt-2',
              ctx.product && 'md:px-4 md:py-3',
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
      className={cn(
        'relative overflow-x-auto overscroll-x-contain rounded-field border border-line',
        // Mahsulot desktopda (maket DesktopProduct): radius 14, matn 15/22, katak 12px 16px
        ctx.product && 'md:rounded-card',
      )}
    >
      <table
        className={cn(
          ctx.product ? 'w-max min-w-full md:text-[15px] md:leading-[22px]' : 'w-full',
          'border-collapse border-hidden text-sm leading-5',
        )}
      >
        {headerRow && first && <thead>{renderRow(first, 0)}</thead>}
        <tbody>{rows.map((row, rowIndex) => (headerRow && rowIndex === 0 ? null : renderRow(row, rowIndex)))}</tbody>
      </table>
    </div>
  );
}

/* ---------- Rasm va galereya ---------- */

/**
 * Tekislangan rasm eni mazmunga qarab (`w-fit`) — `mx-auto`/`ml-auto` flex ustunda ham, ro'yxat bandi va jadval
 * katagida (oddiy blok) ham ishlaydi
 */
const IMAGE_ALIGN: Record<string, string> = { left: 'mr-auto w-fit', center: 'mx-auto w-fit', right: 'ml-auto w-fit' };

/**
 * figure ichida rasm (mahsulotda — kattalashtirish havolasi) ham tekislanadi va cho'zilmaydi: flex ustunning
 * `stretch` i o'lchamsiz rasmni ustun eniga kattalashtirib (xira), havolani rasm yonidagi bo'sh joyga yoyardi.
 * Tekislanmagan rasm — chapda.
 */
const IMAGE_ITEMS: Record<string, string> = { left: 'items-start', center: 'items-center', right: 'items-end' };

/**
 * Rasm ma'lumoti. Alt-matn bo'lmasa — izoh (rasmni eng yaxshi tasvirlaydi), izoh ham bo'lmasa — mahsulotda mahsulot
 * nomi (FE-12 C), statik sahifada bo'sh (bezak rasm).
 */
function editorImage(attrs: Attrs, ctx: Ctx): EditorImage | null {
  const src = mediaUrl(attrs.src);
  if (!src) return null;
  // Faylning o'zi — faqat ikkalasi bo'lsa (nisbat aniq)
  const naturalWidth = int(attrs.naturalWidth, 1, 20_000);
  const naturalHeight = int(attrs.naturalHeight, 1, 20_000);
  const natural = naturalWidth !== null && naturalHeight !== null;
  return {
    src,
    alt: str(attrs.alt) ?? str(attrs.caption) ?? ctx.fallbackAlt ?? '',
    // Faqat px o'lcham (son yoki «300px»); foiz — `Figure` da ustun eniga nisbatan
    width: px(attrs.width),
    height: px(attrs.height),
    naturalWidth: natural ? naturalWidth : null,
    naturalHeight: natural ? naturalHeight : null,
    sources: pictureSources(attrs.sources),
  };
}

/** Muharrirda foiz bilan kichraytirilgan rasm («50%») — ustun enining shuncha qismi */
const percentWidth = (attrs: Attrs): number | null => {
  const size = dimension(attrs.width);
  return size && 'percent' in size ? size.percent : null;
};

/**
 * `<img>` ning `width/height` atributlari — brauzer rasm joyini oldindan ajratadi, rasm kelganda matn sakramaydi
 * (FE-14 TC7). Admin bergan px o'lcham; faqat eni berilgan bo'lsa — bo'yi fayl nisbatidan; o'lchamsiz (yoki foizli)
 * rasm — faylning o'zi (ko'rinishi avvalgidek: asl eni, ustunga sig'adi). Fayl o'lchami noma'lum bo'lsa — null.
 */
function imageBox(image: EditorImage): { width: number; height: number } | null {
  const { width, height, naturalWidth, naturalHeight } = image;
  if (width !== null && height !== null) return { width, height };
  if (naturalWidth === null || naturalHeight === null) return null;
  if (width !== null) return { width, height: Math.max(1, Math.round((width * naturalHeight) / naturalWidth)) };
  return { width: naturalWidth, height: naturalHeight };
}

/**
 * Matn ustuni: telefon va planshetda ekran eni − 2×16 px, desktopda (`md`, 900 px dan) ko'pi bilan 780 px
 * (mahsulot tavsifi 780, statik sahifa 760). Brauzer `srcset` dan shu enga yetadigan eng kichik variantni oladi.
 */
const COLUMN = { from: 900, desktop: 780, mobile: 'calc(100vw - 32px)' } as const;
const COLUMN_SIZES = `(min-width: ${COLUMN.from}px) ${COLUMN.desktop}px, ${COLUMN.mobile}`;

/** Galereya ustunlari: telefonda va desktopda (mahsulotda 4 rasm — desktopda bir qatorda) */
interface GalleryColumns {
  mobile: number;
  desktop: number;
}

/** `<source sizes>`: rasm ekranda qancha joy egallaydi (galereya katagi, ustunning N% i, px o'lcham yoki butun ustun) */
function imageSizes(box: { width: number } | null, percent: number | null, gallery: GalleryColumns | null): string {
  if (gallery) {
    return `(min-width: ${COLUMN.from}px) ${Math.ceil(COLUMN.desktop / gallery.desktop)}px, calc((100vw - 32px) / ${gallery.mobile})`;
  }
  if (percent !== null) {
    return `(min-width: ${COLUMN.from}px) ${Math.ceil((COLUMN.desktop * percent) / 100)}px, calc((100vw - 32px) * ${percent / 100})`;
  }
  // Ustundan tor rasm: ekran undan tor bo'lsa — ustun eni, aks holda o'z eni
  if (box && box.width < COLUMN.desktop) return `(max-width: ${box.width + 31}px) ${COLUMN.mobile}, ${box.width}px`;
  return COLUMN_SIZES;
}

function Figure({
  image,
  attrs,
  group,
  index,
  ctx,
  gallery,
}: {
  image: EditorImage;
  attrs: Attrs;
  /** Shu rasm turgan guruh (galereya yoki faqat o'zi) — kattalashtirish oynasida surib ko'riladi */
  group: EditorImage[];
  index: number;
  ctx: Ctx;
  /** Galereya katagi (ustunlar soni) */
  gallery?: GalleryColumns;
}) {
  const inGallery = gallery !== undefined;
  const caption = str(attrs.caption);
  const percent = inGallery ? null : percentWidth(attrs);
  const box = imageBox(image);
  // Mahsulotda joy oldindan ajratiladigan rasm (galereya katagi — o'z kvadrati bilan)
  const sized = !inGallery && box !== null;
  const img = (
    // Matn ichidagi rasm: o'lchami admin bergandek, ekranga sig'adi; birinchi ekrandan pastda — lazy
    // oxlint-disable-next-line nextjs/no-img-element
    <img
      src={image.src}
      alt={image.alt}
      title={str(attrs.title) ?? undefined}
      // Fayl o'lchami noma'lum (eski yozuv) — admin bergani, avvalgidek
      width={box?.width ?? image.width ?? undefined}
      height={box?.height ?? image.height ?? undefined}
      loading="lazy"
      decoding="async"
      className={cn(
        'h-auto max-w-full rounded-card bg-placeholder',
        inGallery && 'aspect-square w-full object-cover',
        // Foizli rasm figure enini to'ldiradi (figure — ustunning N%)
        percent !== null && 'w-full',
        // Mahsulotda o'lchami ma'lum rasm oldindan ajratilgan joyni to'ldiradi
        ctx.product && sized && 'block size-full',
      )}
    />
  );
  // Siqilgan variantlar (AVIF, keyin WebP) — telefon 2560 px lik asl fayl o'rniga ekraniga yetadiganini yuklaydi;
  // variant yo'q bo'lsa (siqilmoqda, eski yozuv) — asl fayl. Tor faylda (1600 px dan kichik) asl fayl ham nomzod —
  // variantlar uning enigacha yetmaydi. `<picture>` joylashuvga ta'sir qilmaydi (`contents`)
  const picture = image.sources.length ? (
    <picture className="contents">
      {image.sources.map((source) => (
        <source
          key={source.type}
          type={source.type}
          srcSet={srcsetWithOriginal(source.srcset, image, COLUMN.desktop * 2)}
          sizes={imageSizes(box ?? (image.width !== null ? { width: image.width } : null), percent, gallery ?? null)}
        />
      ))}
      {img}
    </picture>
  ) : (
    img
  );

  const zoomLabel = image.alt ? `${ctx.t('product.zoomIn')}: ${image.alt}` : ctx.t('product.zoomIn');
  let media: ReactNode = picture;
  if (ctx.product) {
    const { DeferredMedia, Zoom } = ctx.product;
    // Rasm (kattalashtirish havolasi bilan) gidratsiyadan keyin qo'yiladi — asosiy rasm (LCP) bilan tarmoqni
    // bo'lishmaydi; JS siz <noscript> (havola asl faylni ochadi). Joyi oldindan ajratiladi — rasm kelganda matn
    // pastga sakramaydi (CLS)
    const deferred = (
      <DeferredMedia>
        <Zoom
          images={group}
          index={index}
          name={ctx.fallbackAlt ?? image.alt}
          label={zoomLabel}
          className={inGallery || sized ? 'size-full' : 'max-w-full'}
        >
          {picture}
        </Zoom>
      </DeferredMedia>
    );
    media = inGallery ? (
      <span className="block aspect-square w-full rounded-card bg-placeholder">{deferred}</span>
    ) : box ? (
      // Foizli rasm figure enini to'ldiradi, qolgani — o'z eni (ustundan oshmaydi); bo'yi — nisbatdan
      <span
        className="block max-w-full rounded-card bg-placeholder"
        style={{ width: percent !== null ? '100%' : box.width, aspectRatio: `${box.width} / ${box.height}` }}
      >
        {deferred}
      </span>
    ) : (
      deferred
    );
  } else if (inGallery) {
    // Statik sahifa JS'siz: galereya rasmi bosilsa — asl fayl yangi oynada (kattalashadi)
    media = (
      <a
        href={image.src}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={zoomLabel}
        className="block cursor-zoom-in rounded-card"
      >
        {picture}
      </a>
    );
  }

  // Tekislangan (eni mazmunga qarab — `w-fit`) rasm: izoh rasm eniga o'raladi. Boshqalarida (tekislanmagan, foizli,
  // galereya) izoh oddiy blok — jadval katagida ustun enini hisoblashda to'liq qatnashadi
  const wrapCaption = !inGallery && percent === null && pick(IMAGE_ALIGN, attrs.align) !== undefined;
  return (
    // Galereya katagida uzun izoh ustundan chiqib ketmasin (`min-w-0`). Tekislangan rasm (`mx-auto` — eni mazmunga
    // qarab) ajratilgan joy (`width: Npx`) yoki izohdagi uzun so'z bilan sahifadan kengaymasin — `max-w-full`.
    // Foizli rasm figure enini to'ldiradi (`stretch`), qolganlari — `IMAGE_ITEMS`.
    <figure
      className={cn(
        'm-0 flex max-w-full flex-col gap-1.5',
        inGallery ? 'min-w-0' : pick(IMAGE_ALIGN, attrs.align),
        !inGallery && percent === null && (pick(IMAGE_ITEMS, attrs.align) ?? 'items-start'),
        // Izoh juda tor bo'lmaydi (rasm hali yuklanmagan yoki kichik bo'lsa) — kamida 240 px yoki ustun
        wrapCaption && caption && 'min-w-[min(100%,15rem)]',
      )}
      // Foizli rasm: eni — ustunning N% (inline `width` tekislashdagi `w-fit` dan ustun)
      style={percent !== null ? { width: `${percent}%` } : undefined}
    >
      {media}
      {caption && (
        // Tekislangan rasmda izoh figure'ni faqat eng uzun so'zigacha kengaytiradi (`w-min`) va figure eniga
        // o'raladi (`min-w-full max-w-full`): rasmdan uzun izoh figure'ni ustun eniga yoyib, rasmni chap chetga
        // surardi; `w-0` esa jadval ustunini rasm eniga siqib, so'zlarni bo'lib yuborardi
        <figcaption className={cn('text-caption text-muted', wrapCaption && 'w-min min-w-full max-w-full')}>
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

/** 2–4 rasm: 2 — ikki ustun, 3 — uch ustun, 4 — 2×2 (mahsulotda desktopda bir qatorda); bosilsa kattalashadi */
function Gallery({ node, ctx }: { node: EditorNode; ctx: Ctx }) {
  const items = (node.content ?? [])
    .filter((child) => child.type === 'image')
    .map((child) => ({ attrs: child.attrs ?? {}, image: editorImage(child.attrs ?? {}, ctx) }))
    .filter((item): item is { attrs: Attrs; image: EditorImage } => item.image !== null)
    .slice(0, 4);
  const group = items.map((item) => item.image);
  if (!items.length) return null;
  const only = items[0];
  // Bittasi qolgan bo'lsa (qolganlarining manzili noto'g'ri) — oddiy rasm
  if (items.length === 1 && only)
    return <Figure image={only.image} attrs={only.attrs} group={group} index={0} ctx={ctx} />;
  const mobile = items.length === 3 ? 3 : 2;
  const columns: GalleryColumns = { mobile, desktop: ctx.product && items.length === 4 ? 4 : mobile };
  return (
    <div
      className={cn(
        'grid gap-2 md:gap-3',
        items.length === 3 ? 'grid-cols-3' : 'grid-cols-2',
        // Mahsulotda 4 ta rasm desktopda bir qatorda (mobilda 2×2)
        ctx.product && items.length === 4 && 'md:grid-cols-4',
      )}
    >
      {items.map((item, index) => (
        <Figure
          key={index}
          image={item.image}
          attrs={item.attrs}
          group={group}
          index={index}
          ctx={ctx}
          gallery={columns}
        />
      ))}
    </div>
  );
}

/* ---------- Video ---------- */

function YouTube({ attrs, ctx }: { attrs: Attrs; ctx: Ctx }) {
  // watch?v=, youtu.be, shorts, embed, live; ID qat'iy tekshiriladi
  const video = parseVideo(str(attrs.src));
  if (video?.kind !== 'youtube') return null;
  const start = int(attrs.start, 1, 86_400) ?? (video.start || null);
  if (ctx.product) {
    // Mahsulotda avval muqova, bosilganda pleyer (YouTube skriptlari sahifa bilan yuklanmaydi); o'chirilgan — xabar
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

/**
 * Instagram Reels (yoki videoli post) — Instagram'ning o'z pleyeri (embed), o'zi boshlanmaydi. Manzil faqat ID
 * dan yasaladi. Mahsulotda — muqova, bosilganda pleyer; statik sahifada (JS siz) — lazy iframe.
 */
function Instagram({ attrs, ctx }: { attrs: Attrs; ctx: Ctx }) {
  const video = parseInstagram(attrs.src);
  if (!video) return null;
  const title = ctx.fallbackAlt ?? ctx.t('richText.instagramReels');
  if (ctx.product) {
    const { VideoEmbed } = ctx.product;
    return <VideoEmbed video={video} title={title} playLabel={ctx.t('product.playVideo')} />;
  }
  return (
    <div className="w-full" style={{ maxWidth: INSTAGRAM_FRAME.maxWidth }}>
      {/* Balandlik enga bog'liq (4:5 video + Instagram sarlavhasi va pastki qismi) — JS siz ham aniq */}
      <div
        className="relative overflow-hidden rounded-card border border-line bg-white"
        style={{ paddingBottom: INSTAGRAM_PADDING }}
      >
        <iframe
          src={instagramEmbedUrl(video)}
          title={title}
          loading="lazy"
          scrolling="no"
          allow="encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 size-full border-0"
        />
      </div>
    </div>
  );
}

/* ---------- Tugma ---------- */

/** Tugma matni bo'sh bo'lsa — standart (docs/editor.md) */
const BUTTON_TEXT: Record<string, MessageKey> = {
  telegram: 'contact.writeTelegram',
  phone: 'staticPage.callAction',
  whatsapp: 'staticPage.buttonWhatsapp',
  link: 'staticPage.buttonMore',
};
/**
 * Tugma joylashuvi: flex ustunda — `self-*`, ro'yxat bandi va jadval katagida (oddiy blok) — tugma blok (`flex w-fit`)
 * va chetdagi `auto` margin
 */
const BUTTON_ALIGN: Record<string, string> = {
  left: 'self-start',
  center: 'self-center mx-auto',
  right: 'self-end ml-auto',
};

function EditorButton({ attrs, ctx }: { attrs: Attrs; ctx: Ctx }) {
  const button = buttonLink(attrs, ctx.locale);
  const defaultText = button && pick(BUTTON_TEXT, button.kind);
  if (!button || !defaultText) return null;
  const { kind, link } = button;
  const text = str(attrs.text) ?? ctx.t(defaultText);
  // Matn (API: 80 belgigacha) kesilmaydi — telefonda ikki qatorga o'tadi, tugma balandligi kamida 44 px
  const wrap = cn(
    'flex h-auto min-h-11 w-fit max-w-full whitespace-normal py-2 text-center',
    pick(BUTTON_ALIGN, attrs.align) ?? 'self-start',
  );
  const className = ctx.product
    ? // Mahsulot tavsifida (maket Product: «Oʻlcham tanlashda yordam») — oq, chegarali, telefonda to'liq kenglik
      buttonClass(
        { variant: 'secondary', size: 'md' },
        cn(wrap, 'border border-field bg-white hover:bg-surface max-sm:w-full max-sm:self-stretch'),
      )
    : buttonClass({ variant: kind === 'link' ? 'outline' : 'primary', size: 'md' }, wrap);
  const icon =
    kind === 'telegram' ? (
      <TelegramIcon size={18} strokeWidth={1.8} className="shrink-0" />
    ) : kind === 'phone' ? (
      <PhoneIcon size={18} strokeWidth={1.8} className="shrink-0" />
    ) : kind === 'whatsapp' ? (
      <WhatsappIcon size={18} className="shrink-0" />
    ) : null;
  // Telefon, Telegram va WhatsApp — Meta «Contact» hodisasi bilan (README: faqat ContactLink orqali)
  if (kind !== 'link') {
    return (
      <ContactLink href={link.href} className={className}>
        {icon}
        <span className="min-w-0 break-words">{text}</span>
      </ContactLink>
    );
  }
  const content = <span className="min-w-0 break-words">{text}</span>;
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
 * `page` (standart) — statik sahifa. `product` — mahsulot tavsifi va «To'lov va yetkazish» (FE-07, FE-12): sarlavhalar
 * bir daraja pastda, YouTube, Reels va video bosilgandagina yuklanadi (o'chirilgan bo'lsa — xabar), rasmlar
 * gidratsiyadan keyin (LCP) va bosilsa kattalashadi, jadval kataklari 18rem bilan, 4 rasmli galereya desktopda bir
 * qatorda, tugmalar telefonda to'liq kenglikda.
 */
type RichTextProps = RichTextBaseProps &
  ({ variant?: 'page'; media?: never } | { variant: 'product'; media: ProductMedia });

/** Hujjatda ko'rinadigan narsa bormi (matn, to'g'ri manbali rasm/video, to'g'ri tugma, chiziq) */
export function hasRichContent(doc: EditorNode | null | undefined): boolean {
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
