/**
 * Saytdagi havola (banner, e'lon satri): faqat `https://…` yoki sayt ichidagi yo'l `/…`.
 * `javascript:`, `data:`, `http:`, protokolsiz `//boshqa.uz` va boshqaruv belgilari — rad.
 */
export function isSafeLink(value: string): boolean {
  // eslint-disable-next-line no-control-regex -- bo'sh joy, boshqaruv belgilari va teskari slesh — rad
  if (!value || value.length > 500 || /[\s\u0000-\u001f\u007f\\]/.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const SAFE_LINK_MESSAGE = "Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)";
