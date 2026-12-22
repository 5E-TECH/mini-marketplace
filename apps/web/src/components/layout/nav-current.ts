/** `aria-current` qiymati: `page` — shu sahifaning o'zi, `true` — sahifa shu bo'lim ichida (bola kategoriya) */
export type NavCurrent = 'page' | 'true' | undefined;

/**
 * Menyudagi havola hozir ochiq sahifaga tegishlimi: xaridor qaysi bo'limda turgani menyuda belgilanadi.
 * `slugs` — shu bo'limga kiradigan kategoriyalar (ota kategoriyada — bolalari).
 *
 * Manzil to'liq solishtiriladi: mos yo'li yo'q manzilda (`/uz/catalog/kiyim/x` → 404) server boshqa yo'lni ko'radi,
 * bo'lim belgilansa server va brauzer HTML'i farq qilardi.
 */
export function navCurrent(pathname: string, href: string, slugs: readonly string[] = []): NavCurrent {
  if (pathname === href) return 'page';
  const slug = /^\/[a-z]{2}\/catalog\/([^/]+)$/.exec(pathname)?.[1];
  return slug !== undefined && slugs.includes(slug) ? 'true' : undefined;
}
