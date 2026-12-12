import type { SiteImage } from '@/lib/api/types';
import type { ProductVideo } from '@/lib/product';

/*
 * Muharrir videolari va rasmlari uchun sof funksiyalar va turlar — server renderer (`RichText`) ham, mahsulot
 * sahifasining client komponentlari (`VideoEmbed`, `EditorZoom`) ham ishlatadi. Bu yerda React yo'q.
 */

/** Instagram Reels yoki videoli post (API `instagramVideo` bilan bir xil qoida, docs/editor.md) */
export interface InstagramVideo {
  kind: 'instagram';
  /** `reel` (Reels, `/reels/`, `/tv/`) yoki `p` (post) */
  path: 'reel' | 'p';
  code: string;
}

/** Muharrirdagi har qanday video: YouTube, o'z fayli yoki Instagram */
export type EmbedVideo = ProductVideo | InstagramVideo;

const INSTAGRAM_HOSTS = new Set(['instagram.com', 'www.instagram.com']);
const INSTAGRAM_PATH = /^\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,64})(?:\/embed(?:\/captioned)?)?\/?$/;

/** `https://www.instagram.com/reel/KOD/` (va `/reels/`, `/tv/`, `/p/`) → video; boshqa sayt yoki shakl — null */
export function parseInstagram(value: unknown): InstagramVideo | null {
  if (typeof value !== 'string') return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  if (!INSTAGRAM_HOSTS.has(url.hostname.toLowerCase())) return null;
  const match = INSTAGRAM_PATH.exec(url.pathname);
  if (!match?.[2]) return null;
  return { kind: 'instagram', path: match[1] === 'p' ? 'p' : 'reel', code: match[2] };
}

/** Instagram sahifasi (JS siz havola) */
export const instagramPageUrl = (video: InstagramVideo) => `https://www.instagram.com/${video.path}/${video.code}/`;

/** Instagram'ning o'z embed sahifasi (iframe) — ID dan yasaladi, muharrir matnidan hech narsa qo'shilmaydi */
export const instagramEmbedUrl = (video: InstagramVideo) =>
  `https://www.instagram.com/${video.path}/${video.code}/embed/`;

/**
 * Instagram embed o'lchami (o'lchandi, 300–540 px): video 4:5 (balandligi = en × 1.25) va yuqori/pastki qism
 * 208 px. `padding-bottom` foizi enga nisbatan — JS siz ham aniq balandlik.
 */
export const INSTAGRAM_FRAME = {
  maxWidth: 400,
  minWidth: 326,
  ratio: 1.25,
  chrome: 208,
} as const;

/**
 * Embed qutisining `padding-bottom` qiymati. Foiz OTA-elementning eniga nisbatan hisoblanadi, shuning uchun en
 * cheklovi (`maxWidth`) tashqi qutida, bu qiymat esa uning ichidagi qutida bo'lishi shart — aks holda keng
 * ekranda 400 px qutining balandligi butun ustun eniga qarab cho'zilib ketadi.
 */
export const INSTAGRAM_PADDING = `calc(${INSTAGRAM_FRAME.ratio * 100}% + ${INSTAGRAM_FRAME.chrome}px)`;

/**
 * Muharrir rasmi (`RichText` va kattalashtirish oynasi `EditorZoom`). `src` — asl fayl (siqish tugaguncha ham
 * ishlaydi, zaxira). API saytga berishda fayl bazada bo'lsa qo'shadi (docs/editor.md): `sources` — AVIF/WebP
 * `srcset` (mahsulot galereyasidagidek), `naturalWidth/Height` — asl fayl o'lchami.
 */
export interface EditorImage {
  src: string;
  alt: string;
  /** Admin bergan ko'rsatish o'lchami (px); foiz yoki berilmagan — null */
  width: number | null;
  height: number | null;
  /** Faylning o'zi (API `naturalWidth/Height`); eski yozuv yoki bazada yo'q fayl — null */
  naturalWidth: number | null;
  naturalHeight: number | null;
  /** `<picture>` manbalari; siqilguncha (yoki eski yozuvda) bo'sh — faqat asl fayl */
  sources: SiteImage['sources'];
}

const SOURCE_TYPES = new Set(['image/avif', 'image/webp']);
const SRCSET_WIDTH = /^\d{1,5}w$/;

/** `srcset` nomzodi manzili: faqat http(s) (API o'z xotiramizdagi variantni beradi) */
function httpUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * API bergan `sources` (rasm tugunining `sources` atributi): faqat AVIF/WebP, har nomzod — http(s) manzil va
 * kenglik (`… 400w`). Noto'g'ri manba butunlay tashlanadi — rasm asl fayl bilan chiqadi.
 */
export function pictureSources(value: unknown): SiteImage['sources'] {
  if (!Array.isArray(value)) return [];
  const out: SiteImage['sources'] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const { type, srcset } = item as Record<string, unknown>;
    if (typeof type !== 'string' || !SOURCE_TYPES.has(type) || typeof srcset !== 'string') continue;
    if (out.some((source) => source.type === type)) continue;
    const candidates = srcset.split(',').map((part) => {
      const [url, width, ...rest] = part.trim().split(/\s+/);
      const href = httpUrl(url);
      return href && width && SRCSET_WIDTH.test(width) && !rest.length ? `${href} ${width}` : null;
    });
    if (candidates.length && candidates.every((candidate) => candidate !== null)) {
      out.push({ type, srcset: candidates.join(', ') });
    }
  }
  return out;
}

/** `srcset` dagi eng katta kenglik (`pictureSources` tekshirgan: har nomzod `… 400w`) */
const widestCandidate = (srcset: string): number =>
  Math.max(0, ...srcset.split(',').map((part) => Number.parseInt(part.trim().split(/\s+/)[1] ?? '', 10) || 0));

/**
 * `<source srcset>` + asl fayl. Brauzer mos `<source>` topsa faqat uning nomzodlaridan tanlaydi (`<img src>` ga
 * qaramaydi), API esa variantni faqat fayl enigacha yasaydi (400/800/1200/1600, `image-pipeline.ts`): 691 px lik
 * infografika yoki o'lchamlar jadvalida faqat 400w bor — usiz rasm 691 px joyga cho'zilib, matni xira bo'lardi
 * (FE-12 S). Shuning uchun eng katta variant `cover` px dan (ustun 2x ekranda) tor va fayl undan keng bo'lsa —
 * asl fayl ham nomzod (brauzer uni faqat variant yetmaganda oladi). Katta faylda (1600w bor) qo'shilmaydi:
 * 2560 px lik asl fayl (~1 MB) yana yuklanmasin (FE-14 TC7).
 */
export function srcsetWithOriginal(
  srcset: string,
  image: Pick<EditorImage, 'src' | 'naturalWidth'>,
  cover: number,
): string {
  const widest = widestCandidate(srcset);
  return image.naturalWidth !== null && image.naturalWidth > widest && widest < cover
    ? `${srcset}, ${image.src} ${image.naturalWidth}w`
    : srcset;
}

/** YouTube o'chirilgan (yoki yo'q) videoning muqovasi o'rniga 120×90 kulrang rasm qaytaradi (status 404) */
export const isMissingYoutubeThumb = (img: HTMLImageElement) =>
  img.complete && img.naturalWidth > 0 && img.naturalWidth <= 120 && img.naturalHeight <= 90;
