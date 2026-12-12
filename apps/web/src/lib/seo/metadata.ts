import type { Metadata } from 'next';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { seoAlternates } from './alternates';
import { robotsFor, type RobotsMode } from './indexing';
import type { Languages } from './languages';
import { defaultOgImage } from './open-graph';

export interface OgImage {
  url: string;
  width?: number | null;
  height?: number | null;
  alt?: string;
}

export interface PageSeo {
  locale: Locale;
  /** Til prefiksisiz yo'l: `/`, `/catalog`, `/product/paxta-futbolka` */
  path: string;
  /** Sahifa nomi — layout shabloni « — Tarvuz market» qo'shadi */
  title: string;
  /** Shablonsiz sarlavha (bosh sahifa nomida sayt nomi bor) */
  absoluteTitle?: boolean;
  description: string;
  /** Sahifa qaysi tillarda bor (standart — ikkala til). Tarjimasiz kontent — `['uz']` */
  languages?: Languages;
  robots?: RobotsMode;
  /** Kanonik boshqa sahifaga ishora qilsa (buyurtma sahifasi → mahsulot), til prefiksisiz yo'l */
  canonicalPath?: string;
  og?: {
    /**
     * `product` — mahsulot va buyurtma sahifasi: `og:type` va `product:*` teglarini sahifa `<ProductOgMeta>` bilan
     * chizadi (Next `openGraph` bu turni bilmaydi), shuning uchun bu yerda `og:type` berilmaydi. Standart — `website`.
     */
    type?: 'website' | 'product';
    title?: string;
    description?: string;
    /** `og:url` kanonikdan farq qilsa (buyurtma sahifasi o'z manzili bilan ulashiladi), til prefiksi bilan */
    url?: string;
    /** Rasm yo'q (rasmsiz mahsulot, ro'yxat sahifalari) — do'kon logotipli standart rasm 1200×630 */
    image?: OgImage | null;
  };
}

export function ogLocale(locale: Locale): string {
  return locale === 'ru' ? 'ru_RU' : 'uz_UZ';
}

/**
 * Sahifa metadata'si bitta joyda: sarlavha, tavsif, kanonik, hreflang, Open Graph (url, nom, tavsif, rasm — bo'lmasa
 * standart rasm) va robots (staging'da hammasi `noindex`). Har sahifa `generateMetadata` da shuni chaqiradi —
 * layout'dan bosh sahifaning kanonik/hreflang'i meros qolmaydi (ildiz layout ularni bermaydi).
 *
 * Next `openGraph` ni layout'dagisi bilan birlashtirmaydi, almashtiradi — shuning uchun umumiy maydonlar
 * (sayt nomi, til, tur) har safar to'liq beriladi.
 */
export function pageMetadata(seo: PageSeo): Metadata {
  const t = getT(seo.locale);
  const siteName = t('meta.siteName');
  const alternates = seoAlternates(seo.locale, seo.canonicalPath ?? seo.path, seo.languages);
  const image = seo.og?.image ?? defaultOgImage(seo.locale);
  const robots = robotsFor(seo.robots);
  return {
    title: seo.absoluteTitle ? { absolute: seo.title } : seo.title,
    description: seo.description,
    alternates,
    openGraph: {
      ...(seo.og?.type === 'product' ? {} : { type: 'website' as const }),
      siteName,
      locale: ogLocale(seo.locale),
      url: seo.og?.url ?? (alternates.canonical as string),
      title: seo.og?.title ?? (seo.absoluteTitle ? seo.title : `${seo.title} — ${siteName}`),
      description: seo.og?.description ?? seo.description,
      images: [
        {
          url: image.url,
          width: image.width ?? undefined,
          height: image.height ?? undefined,
          alt: image.alt,
        },
      ],
    },
    ...(robots ? { robots } : {}),
  };
}

/**
 * Sahifa 404 beradi (mahsulot, kategoriya yoki statik sahifa yo'q): sarlavha «Bu sahifa topilmadi», kanonik va
 * hreflang yo'q. `noindex` ni Next 404 javobiga o'zi qo'shadi.
 */
export function notFoundMetadata(locale: Locale): Metadata {
  return { title: getT(locale)('notFound.title'), alternates: {} };
}

/**
 * Indekslanmaydigan yordamchi sahifa (rahmat, 404, muvaffaqiyat): kanonik va hreflang yo'q (ildiz layout'dan
 * ham meros qolmaydi), `noindex`.
 */
export function privateMetadata(
  title: string | undefined,
  mode: Exclude<RobotsMode, 'index'> = 'noindex-nofollow',
): Metadata {
  return {
    ...(title !== undefined ? { title } : {}),
    robots: robotsFor(mode),
    alternates: {},
  };
}
