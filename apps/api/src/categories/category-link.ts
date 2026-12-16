/**
 * «Boshqa havola» banneri kategoriya sahifasiga olib boradimi (a3-03 — o'chirishdan oldin, a3-rv-R2 — yashirilgan
 * yoki yo'q kategoriyaga olib boradigan banner saytda chiqmaydi). Sayt yo'li `/catalog/<havola>`: tilli (`/uz`, `/ru`),
 * filtrli `?…` yoki `#…` bilan ham, saytning to'liq manzili bilan ham.
 */

const CATALOG_LINK = /^(?:\/(?:uz|ru))?\/catalog\/([^/?#]+)\/?(?:[?#]|$)/i;

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, '');

/** Saytning o'z to'liq manzili («https://nafis.uz/uz/catalog/…», www bilan ham) → yo'l; boshqa sayt — null */
function sitePath(url: string, siteUrl: string | undefined): string | null {
  if (url.startsWith('/')) return url;
  if (!siteUrl) return null;
  try {
    const link = new URL(url);
    return bareHost(link.host) === bareHost(new URL(siteUrl).host) ? `${link.pathname}${link.search}${link.hash}` : null;
  } catch {
    return null;
  }
}

/** Havola kategoriya sahifasiga olib borsa — undagi kategoriya havolasi (kichik harfda); aks holda null */
export function catalogSlugOf(url: string | null, siteUrl?: string): string | null {
  const path = url ? sitePath(url, siteUrl) : null;
  return (path && CATALOG_LINK.exec(path)?.[1]?.toLowerCase()) || null;
}

/** Havola shu kategoriya sahifasiga olib boradimi (`slugs` — joriy va eski havolalari, 301) */
export function linksToCategory(url: string | null, slugs: readonly string[], siteUrl?: string): boolean {
  const slug = catalogSlugOf(url, siteUrl);
  return slug !== null && slugs.includes(slug);
}
