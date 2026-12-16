import type { Banner } from '@/api/banners';

/**
 * Banner va e'lon satri havolasi — API qoidasi (apps/api/src/common/safe-link.ts) va saytniki
 * (apps/web/src/lib/site-link.ts → `resolveSiteLink`): faqat `https://…` yoki sayt ichidagi yo'l `/…`.
 * `javascript:`, `data:`, `http:`, protokolsiz `//boshqa.uz`, bo'sh joy va teskari slesh — rad.
 * API `https:/t.me` ni (bitta slesh) qabul qiladi, sayt esa uni havola deb hisoblamaydi — admin saytga ergashadi.
 */

export const LINK_MESSAGE =
  'Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)';
export const LINK_MAX = 500;

export function isSafeLink(value: string): boolean {
  // eslint-disable-next-line no-control-regex -- bo'sh joy, boshqaruv belgilari va teskari slesh — rad
  if (!value || value.length > LINK_MAX || /[\s\u0000-\u001f\u007f\\]/.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  if (!/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Sayt yo'liga tilni o'zi qo'shadi: `/uz/catalog` → `/uz/uz/catalog` (404) */
const LOCALE_PREFIX = /^\/(uz|ru)(?=[/?#]|$)/i;

/** Forma qoidasi: bo'sh — `required` hal qiladi; aks holda xavfsiz havola bo'lsin */
export function linkProblem(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return null;
  if (trimmed.length > LINK_MAX) return `Koʻpi bilan ${LINK_MAX} belgi`;
  if (/^http:\/\//i.test(trimmed)) return 'Havola https:// bilan boshlanishi kerak (http:// xavfsiz emas)';
  if (!isSafeLink(trimmed)) return LINK_MESSAGE;
  if (LOCALE_PREFIX.test(trimmed)) {
    const rest = trimmed.replace(LOCALE_PREFIX, '');
    return `Havolani tilsiz yozing — sayt tilni oʻzi qoʻshadi: ${rest.startsWith('/') ? rest : `/${rest}`}`;
  }
  return null;
}

/**
 * Banner yashirin yoki yo'q kategoriyaga olib boradi (API `deadCategoryTarget`, a3-rv-R2): «Kategoriya» yoki «Boshqa
 * havola» `/catalog/<havola>`. Bunday banner faol bo'lsa ham `/site/home` da chiqmaydi (bosilsa 404 bo'lardi),
 * kategoriya ko'rsatilsa — o'zi qaytadi. «Boshqa havola» da havola doim bor (API talab qiladi), shuning uchun undagi
 * `TARGET_MISSING` — havoladagi kategoriya yo'q. Aksiya va mahsulot bannerida `TARGET_MISSING` — banner chiqadi, faqat
 * hech qayerga olib bormaydi.
 */
export function deadCategoryTarget(banner: Pick<Banner, 'targetType' | 'warnings'>): 'HIDDEN' | 'MISSING' | null {
  const codes = new Set(banner.warnings.map((warning) => warning.code));
  if (codes.has('TARGET_HIDDEN')) return 'HIDDEN';
  if (codes.has('TARGET_MISSING') && (banner.targetType === 'CATEGORY' || banner.targetType === 'URL')) {
    return 'MISSING';
  }
  return null;
}
