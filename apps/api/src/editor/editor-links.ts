import { normalizeUzPhone } from '../orders/phone.js';
import type { ButtonKind } from './editor.schema.js';

// eslint-disable-next-line no-control-regex -- bo'sh joy, boshqaruv belgilari va teskari slesh (`/\evil.uz` = `//evil.uz`)
const UNSAFE_CHARS = /[\s\u0000-\u001f\u007f\\]/;

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * Matndagi havola: `https://`, `http://`, sayt ichidagi `/yo'l`, `tel:` va `mailto:`.
 * `javascript:`, `data:`, `vbscript:`, protokolsiz `//boshqa.uz` — rad (null). To'g'ri havola o'zgarmaydi.
 */
export function contentLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const href = value.trim();
  if (!href || href.length > 2000) return null;
  if (href.startsWith('tel:')) {
    const phone = href.slice(4).replace(/[\s()-]/g, '');
    return /^\+?\d{5,15}$/.test(phone) ? `tel:${phone}` : null;
  }
  if (href.startsWith('mailto:')) {
    return /^mailto:[^\s@<>"'\\]+@[^\s@<>"'\\]+\.[^\s@<>"'\\]+$/.test(href) ? href : null;
  }
  if (UNSAFE_CHARS.test(href)) return null;
  if (href.startsWith('/')) return href.startsWith('//') ? null : href;
  const url = parseUrl(href);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname || url.username || url.password) return null;
  return href;
}

/** Matn yoki fon rangi: `#rgb`, `#rrggbb`, `rgb(…)` → `#rrggbb`. Boshqasi (`url(…)`, `var(…)`, nomlar) — null */
export function cssColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const color = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(color)) return color;
  if (/^#[0-9a-f]{3}$/.test(color)) return `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`;
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(0|1|0?\.\d+|\d{1,3}%)\s*)?\)$/.exec(color);
  if (rgb) {
    const alpha = rgb[4];
    // To'liq shaffof — rang yo'q (Google Docs fon uchun shunday yuboradi)
    if (alpha !== undefined && (alpha === '0' || alpha === '0%' || Number(alpha) === 0)) return null;
    const parts = rgb.slice(1, 4).map(Number);
    if (parts.some((part) => part > 255)) return null;
    return `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
  }
  return null;
}

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com', 'youtu.be']);
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** `1m30s`, `90`, `90s` → soniya */
function seconds(value: string | null): number | null {
  if (!value) return null;
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(value);
  if (!match) return null;
  const total = Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return total > 0 ? total : null;
}

/** YouTube havolasi (watch, youtu.be, shorts, embed, live) → video ID va boshlanish soniyasi */
export function youtubeVideo(value: unknown): { id: string; src: string; start: number | null } | null {
  if (typeof value !== 'string') return null;
  const url = parseUrl(value.trim());
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:') || !YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null;
  const path = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (url.hostname.toLowerCase() === 'youtu.be') id = path[0] ?? null;
  else if (path[0] === 'watch') id = url.searchParams.get('v');
  else if (['embed', 'shorts', 'live', 'v'].includes(path[0] ?? '')) id = path[1] ?? null;
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return { id, src: `https://www.youtube.com/watch?v=${id}`, start: seconds(url.searchParams.get('t') ?? url.searchParams.get('start')) };
}

/** Instagram Reels (yoki videoli post) havolasi → `https://www.instagram.com/reel/KOD/` */
export function instagramVideo(value: unknown): { code: string; src: string } | null {
  if (typeof value !== 'string') return null;
  const url = parseUrl(value.trim());
  if (!url || url.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(url.hostname.toLowerCase())) return null;
  const match = /^\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,64})(?:\/embed(?:\/captioned)?)?\/?$/.exec(url.pathname);
  if (!match) return null;
  const kind = match[1] === 'p' ? 'p' : 'reel';
  return { code: match[2], src: `https://www.instagram.com/${kind}/${match[2]}/` };
}

const MEDIA_KEY = /^media\/\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-z0-9][a-z0-9._-]{0,60}$/;
const MEDIA_KEY_IN_PATH = /\/(media\/\d{4}\/\d{2}\/[0-9a-f-]{36}\/[a-z0-9][a-z0-9._-]{0,60})$/;
const IMAGE_EXT = /\.(jpe?g|png|webp|avif|gif|svg)$/;
const VIDEO_EXT = /\.(mp4|webm)$/;

/**
 * O'z xotiramizdagi fayl manzili (`POST /admin/media` qaytargan `url`).
 * `anyHost` — saytga chiqarishda: eski yoki boshqa ochiq manzildagi (CDN almashgan) fayl ham joriy manzilga o'giriladi.
 */
export function mediaSrc(value: unknown, kind: 'image' | 'video', options: { base: string; anyHost?: boolean }): string | null {
  if (typeof value !== 'string') return null;
  const src = value.trim();
  if (!src || src.length > 1000 || UNSAFE_CHARS.test(src)) return null;
  let key: string | null = null;
  if (src.startsWith(options.base)) {
    key = src.slice(options.base.length);
  } else if (options.anyHost) {
    const path = src.startsWith('/') ? src : parseUrl(src)?.pathname;
    key = path ? (MEDIA_KEY_IN_PATH.exec(path)?.[1] ?? null) : null;
  }
  if (!key || !MEDIA_KEY.test(key)) return null;
  if (!(kind === 'image' ? IMAGE_EXT : VIDEO_EXT).test(key)) return null;
  return `${options.base}${key}`;
}

/** Tugma havolasi turiga qarab: Telegram → https://t.me/…, telefon → tel:+…, WhatsApp → https://wa.me/…, havola → https:// yoki / */
export function buttonHref(kind: ButtonKind, value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > 500) return null;
  switch (kind) {
    case 'telegram': {
      const username = /^(?:@|(?:https?:\/\/)?(?:t\.me|telegram\.me)\/)?([A-Za-z][A-Za-z0-9_]{3,31})\/?$/.exec(raw);
      if (username) return `https://t.me/${username[1]}`;
      const invite = /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(\+[A-Za-z0-9_-]{5,64}|joinchat\/[A-Za-z0-9_-]{5,64})\/?$/.exec(raw);
      return invite ? `https://t.me/${invite[1]}` : null;
    }
    case 'phone': {
      const phone = raw.replace(/^tel:/, '');
      const uz = normalizeUzPhone(phone);
      if (uz) return `tel:${uz}`;
      const compact = phone.replace(/[\s()-]/g, '');
      return /^\+\d{7,15}$/.test(compact) ? `tel:${compact}` : null;
    }
    case 'whatsapp': {
      const link = /^(?:https?:\/\/)?(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=)\+?(\d{7,15})\/?$/.exec(raw);
      if (link) return `https://wa.me/${link[1]}`;
      const uz = normalizeUzPhone(raw);
      if (uz) return `https://wa.me/${uz.slice(1)}`;
      const compact = raw.replace(/[\s()-]/g, '');
      return /^\+?\d{7,15}$/.test(compact) ? `https://wa.me/${compact.replace('+', '')}` : null;
    }
    case 'link': {
      const href = contentLink(raw);
      return href && (href.startsWith('/') || href.startsWith('https://')) ? href : null;
    }
  }
}
