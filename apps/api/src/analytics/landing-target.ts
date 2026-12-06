/** Mijoz tushgan sahifa: til prefiksi (`/uz`, `/ru`) va UTM'siz yo'l */
export type LandingRef =
  | { kind: 'order' | 'product' | 'category'; slug: string }
  | { kind: 'promotion'; id: number }
  | { kind: 'home' };

const SLUG = /^[a-z0-9-]{1,200}$/;

/**
 * Saytdagi yo'lni (yoki to'liq havolani) tahlil qiladi: `/uz/order/<slug>`, `/ru/product/<slug>`,
 * `/uz/catalog/<slug>`, `/uz/promotions?promotion=<id>`, `/uz`. Boshqa sahifa — null.
 */
export function parseLanding(path: string | null | undefined): LandingRef | null {
  if (!path) return null;
  let url: URL;
  try {
    url = new URL(path, 'http://sayt.local');
  } catch {
    return null;
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'uz' || parts[0] === 'ru') parts.shift();
  if (!parts.length) return { kind: 'home' };
  const slug = (parts[1] ?? '').toLowerCase();
  if (parts.length === 2 && SLUG.test(slug)) {
    if (parts[0] === 'order' || parts[0] === 'product') return { kind: parts[0], slug };
    if (parts[0] === 'catalog') return { kind: 'category', slug };
  }
  if (parts.length === 1 && parts[0] === 'promotions') {
    const id = Number(url.searchParams.get('promotion'));
    if (Number.isInteger(id) && id > 0) return { kind: 'promotion', id };
  }
  return null;
}

/**
 * Natijalar kaliti: `order:12`, `product:12`, `category:5`, `promotion:3`, `home`.
 * Slug emas, ID — mahsulot nomi (slug) o'zgarsa ham eski kirishlar va buyurtmalar o'sha havolaga tegishli bo'lib qoladi.
 */
export const targetKey = {
  order: (productId: number) => `order:${productId}`,
  product: (productId: number) => `product:${productId}`,
  category: (categoryId: number) => `category:${categoryId}`,
  promotion: (promotionId: number) => `promotion:${promotionId}`,
  home: () => 'home',
};
