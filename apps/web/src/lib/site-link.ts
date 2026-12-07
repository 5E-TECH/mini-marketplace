/** Admin kiritgan havola: tashqi sayt yoki sayt ichidagi yo'l. */
export type SiteLink = { external: true; href: string } | { external: false; path: string };

/**
 * E'lon satri, banner va boshqa admin havolalari uchun yagona qoida:
 * `https://…` — tashqi sayt (yangi oynada), `/…` — sayt yo'li (til prefiksi bilan ochiladi),
 * qolgani (`//…`, `http://`, `javascript:` va h.k.) — havola emas.
 */
export function resolveSiteLink(path: string | null | undefined): SiteLink | null {
  if (!path) return null;
  if (/^https:\/\//i.test(path)) return { external: true, href: path };
  if (path.startsWith('/') && !path.startsWith('//')) return { external: false, path };
  return null;
}
