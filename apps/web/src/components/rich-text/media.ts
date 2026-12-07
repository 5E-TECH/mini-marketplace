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
 * Muharrir rasmi — kattalashtirish oynasi uchun (`EditorZoom`). API muharrir rasmlariga variant bermaydi,
 * shuning uchun faqat asl fayl.
 */
export interface EditorImage {
  src: string;
  alt: string;
  width: number | null;
  height: number | null;
}

/** YouTube o'chirilgan (yoki yo'q) videoning muqovasi o'rniga 120×90 kulrang rasm qaytaradi (status 404) */
export const isMissingYoutubeThumb = (img: HTMLImageElement) =>
  img.complete && img.naturalWidth > 0 && img.naturalWidth <= 120 && img.naturalHeight <= 90;
