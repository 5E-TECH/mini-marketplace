import type { ShopInfo } from '@/lib/api/types';
import { formatPhoneDigits, UZ_PHONE_DIGITS } from '@/lib/phone';

/**
 * Do'kon kontaktlaridan havolalar. Admin sozlamasida (apps/api/src/settings/settings.schemas.ts):
 * telefon — `+998XXXXXXXXX`, Telegram va Instagram — nom (@ siz), Facebook/YouTube/TikTok — https havola.
 * Bo'sh yoki noto'g'ri qiymat — null: sahifada bo'sh ikonka chiqmaydi.
 */

/** `tel:` havolasi: faqat raqamlar va boshidagi + */
export function telHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 5) return null;
  return `tel:${phone.trim().startsWith('+') ? '+' : ''}${digits}`;
}

/** «+998712000000» → «+998 71 200 00 00»; boshqa format — o'zgarishsiz */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 3 + UZ_PHONE_DIGITS && digits.startsWith('998')) {
    return `+998 ${formatPhoneDigits(digits.slice(3))}`;
  }
  return phone.trim();
}

const HANDLE = {
  telegram: /^[A-Za-z][A-Za-z0-9_]{4,31}$/,
  instagram: /^[A-Za-z0-9._]{1,30}$/,
};

/** Nom yoki to'liq havola: «@tarvuz_market», «tarvuz_market», «https://t.me/tarvuz_market» */
function handle(value: string | null | undefined, kind: keyof typeof HANDLE, host: RegExp): string | null {
  if (!value) return null;
  let name = value.trim().replace(/^@/, '');
  const fromUrl = name.match(new RegExp(`^(?:https?://)?(?:www\\.)?${host.source}/([^/?#]+)`, 'i'));
  const fromPath = fromUrl?.[1];
  if (fromPath) name = fromPath.replace(/^@/, '');
  return HANDLE[kind].test(name) ? name : null;
}

export function telegramUrl(value: string | null | undefined): string | null {
  const name = handle(value, 'telegram', /(?:t\.me|telegram\.me)/);
  return name ? `https://t.me/${name}` : null;
}

export function instagramUrl(value: string | null | undefined): string | null {
  const name = handle(value, 'instagram', /instagram\.com/);
  return name ? `https://www.instagram.com/${name}/` : null;
}

/** Facebook, YouTube, TikTok — admin to'liq https havola kiritadi */
export function httpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export type SocialKind = 'telegram' | 'instagram' | 'facebook' | 'youtube' | 'tiktok';

export interface SocialLink {
  kind: SocialKind;
  href: string;
}

/** Ijtimoiy tarmoqlar — faqat kiritilganlari, doimiy tartibda */
export function socialLinks(shop: Pick<ShopInfo, SocialKind>): SocialLink[] {
  const links: [SocialKind, string | null][] = [
    ['instagram', instagramUrl(shop.instagram)],
    ['telegram', telegramUrl(shop.telegram)],
    ['facebook', httpsUrl(shop.facebook)],
    ['youtube', httpsUrl(shop.youtube)],
    ['tiktok', httpsUrl(shop.tiktok)],
  ];
  return links.filter((link): link is [SocialKind, string] => link[1] !== null).map(([kind, href]) => ({ kind, href }));
}
