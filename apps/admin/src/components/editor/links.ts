/**
 * Havola, rang, video va tugma manzillari — API qoidalarining nusxasi (`apps/api/src/editor/editor-links.ts`).
 * Muharrir faqat API o'zgartirmasdan qabul qiladigan qiymatni yozadi: saqlab qayta ochganda matn o'zgarmaydi,
 * noto'g'ri havola esa saqlashdan oldin, maydon ostida aytiladi (TC6). Moslik `contract.spec.ts` da API kodi bilan
 * tekshiriladi.
 */

export type ButtonKind = 'telegram' | 'phone' | 'whatsapp' | 'link';

export const BUTTON_KINDS: readonly ButtonKind[] = ['telegram', 'phone', 'whatsapp', 'link'];

/** Matni bo'sh tugma — API shu yozuvni qo'yadi (docs/editor.md) */
export const BUTTON_DEFAULT_TEXT: Record<ButtonKind, string> = {
  telegram: 'Telegramda yozish',
  phone: 'Qoʻngʻiroq qilish',
  whatsapp: 'WhatsApp',
  link: 'Batafsil',
};

// eslint-disable-next-line no-control-regex -- bo'sh joy, boshqaruv belgilari va teskari slesh (`/\evil.uz` = `//evil.uz`)
const UNSAFE_CHARS = /[\s\u0000-\u001f\u007f\\]/;

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** Boshqaruv belgilari olib tashlanadi, qator ko'chirish — bo'sh joy (API `cleanText`) */
export function cleanText(value: string): string {
  // eslint-disable-next-line no-control-regex -- boshqaruv belgilari
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[\t\n\r\u2028\u2029]/g, ' ');
}

/**
 * Matndagi havola: `https://`, `http://`, sayt ichidagi `/yo'l`, `tel:` va `mailto:`. `javascript:`, `data:`,
 * protokolsiz `//boshqa.uz` — null. `tel:` dagi bo'sh joy va chiziqlar olib tashlanadi (API ham shunday saqlaydi).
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
  if (
    !url ||
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    !url.hostname ||
    url.username ||
    url.password
  ) {
    return null;
  }
  return href;
}

/**
 * Admin yozgan manzil → havola: «tarvuz.uz/catalog» → https://…, «+998 90 123 45 67» → tel:…, «a@b.uz» → mailto:….
 * Yaroqsiz bo'lsa — null.
 */
export function normalizeLinkInput(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^(https?:|tel:|mailto:|\/)/i.test(value)) {
    return contentLink(value.replace(/^(https?|tel|mailto):/i, (scheme) => scheme.toLowerCase()));
  }
  if (/^\+?[\d\s()-]{7,20}$/.test(value)) return contentLink(`tel:${value}`);
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(value)) return contentLink(`mailto:${value}`);
  if (/^[\p{L}\d-]+(\.[\p{L}\d-]+)+([/?#].*)?$/u.test(value)) return contentLink(`https://${value}`);
  return null;
}

/** Matn yoki fon rangi: `#rgb`, `#rrggbb`, `rgb(…)` → `#rrggbb` (kichik harf). Boshqasi — null */
export function cssColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const color = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(color)) return color;
  if (/^#[0-9a-f]{3}$/.test(color)) {
    return `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`;
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(0|1|0?\.\d+|\d{1,3}%)\s*)?\)$/.exec(
    color,
  );
  if (rgb) {
    const alpha = rgb[4];
    if (alpha !== undefined && (alpha === '0' || alpha === '0%' || Number(alpha) === 0)) return null;
    const parts = rgb.slice(1, 4).map(Number);
    if (parts.some((part) => part > 255)) return null;
    return `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
  }
  return null;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
]);
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

function seconds(value: string | null): number | null {
  if (!value) return null;
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(value);
  if (!match) return null;
  const total = Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return total > 0 ? total : null;
}

/** YouTube havolasi (watch, youtu.be, shorts, embed, live) → ID, saqlanadigan manzil va boshlanish soniyasi */
export function youtubeVideo(value: unknown): { id: string; src: string; start: number | null } | null {
  if (typeof value !== 'string') return null;
  const url = parseUrl(value.trim());
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) return null;
  if (!YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null;
  const path = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (url.hostname.toLowerCase() === 'youtu.be') id = path[0] ?? null;
  else if (path[0] === 'watch') id = url.searchParams.get('v');
  else if (['embed', 'shorts', 'live', 'v'].includes(path[0] ?? '')) id = path[1] ?? null;
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return {
    id,
    src: `https://www.youtube.com/watch?v=${id}`,
    start: seconds(url.searchParams.get('t') ?? url.searchParams.get('start')),
  };
}

/** Instagram Reels (yoki videoli post) → `https://www.instagram.com/reel/KOD/` */
export function instagramVideo(value: unknown): { code: string; src: string } | null {
  if (typeof value !== 'string') return null;
  const url = parseUrl(value.trim());
  if (!url || url.protocol !== 'https:') return null;
  if (!['instagram.com', 'www.instagram.com'].includes(url.hostname.toLowerCase())) return null;
  const match = /^\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,64})(?:\/embed(?:\/captioned)?)?\/?$/.exec(url.pathname);
  if (!match?.[2]) return null;
  const kind = match[1] === 'p' ? 'p' : 'reel';
  return { code: match[2], src: `https://www.instagram.com/${kind}/${match[2]}/` };
}

/** O'zbekiston raqami → «+998901234567» (API `orders/phone.ts`) */
export function normalizeUzPhone(input: string): string | null {
  if (/[^\d\s()+-]/.test(input)) return null;
  let digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('998')) digits = digits.slice(3);
  else if (digits.length === 10 && digits.startsWith('8')) digits = digits.slice(1);
  if (digits.length !== 9) return null;
  return `+998${digits}`;
}

/** Tugma havolasi turiga qarab (API `buttonHref`): yaroqsiz — null */
export function buttonHref(kind: ButtonKind, value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > 500) return null;
  switch (kind) {
    case 'telegram': {
      const username = /^(?:@|(?:https?:\/\/)?(?:t\.me|telegram\.me)\/)?([A-Za-z][A-Za-z0-9_]{3,31})\/?$/.exec(raw);
      if (username) return `https://t.me/${username[1]}`;
      const invite =
        /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(\+[A-Za-z0-9_-]{5,64}|joinchat\/[A-Za-z0-9_-]{5,64})\/?$/.exec(raw);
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
      const href = contentLink(raw) ?? normalizeLinkInput(raw);
      return href && (href.startsWith('/') || href.startsWith('https://')) ? href : null;
    }
  }
}

/** Tugma manzili maydonida admin ko'radigan qiymat (`tel:+998…` → `+998…`) */
export function buttonInputValue(kind: ButtonKind, href: string): string {
  if (kind === 'phone') return href.replace(/^tel:/, '');
  if (kind === 'whatsapp') return href.replace(/^https:\/\/wa\.me\//, '+');
  if (kind === 'telegram') return href.replace(/^https:\/\/t\.me\/(?!\+|joinchat)/, '@');
  return href;
}

const MEDIA_PATH =
  /\/media\/\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-z0-9][a-z0-9._-]{0,60}$/;

/**
 * O'z xotiramizdagi fayl manzili (`POST /admin/media` qaytargan `url`). API faqat shunday rasm va videoni qoldiradi
 * (boshqa saytdagi rasm, `data:` — olib tashlanadi), shuning uchun muharrir avval faylni yuklaydi.
 */
export function isMediaUrl(value: unknown, kind: 'image' | 'video'): value is string {
  if (typeof value !== 'string' || UNSAFE_CHARS.test(value) || value.length > 1000) return false;
  const url = parseUrl(value);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:') || !MEDIA_PATH.test(url.pathname)) return false;
  return (kind === 'image' ? /\.(jpe?g|png|webp|avif|gif|svg)$/ : /\.(mp4|webm)$/).test(url.pathname);
}
