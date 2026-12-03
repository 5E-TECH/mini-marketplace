import { type Locale, localized } from '../common/locale.js';

export interface TreeCategory {
  id: number;
  slug: string;
  nameUz: string;
  nameRu: string | null;
  showOnHome: boolean;
  iconUrl: string | null;
  children: Omit<TreeCategory, 'children' | 'showOnHome'>[];
}

export interface MenuNode {
  slug: string;
  name: string;
  icon: { url: string } | null;
  count: number;
}

/**
 * Sayt menyusi: soni — nashr etilgan mahsulotlar (ota — o'zi va ko'rinadigan bolalari).
 * Qoida: bo'sh kategoriya (soni 0) menyuda ko'rinmaydi; `includeEmpty` — hammasi.
 * Kirishdagi kategoriyalar allaqachon ko'rinadiganlar va tartiblangan bo'lishi kerak.
 */
export function buildMenuTree(categories: TreeCategory[], published: ReadonlyMap<number, number>, locale: Locale, includeEmpty: boolean) {
  const node = (category: Omit<TreeCategory, 'children' | 'showOnHome'>): MenuNode => ({
    slug: category.slug,
    name: localized(category.nameUz, category.nameRu, locale),
    icon: category.iconUrl ? { url: category.iconUrl } : null,
    count: published.get(category.id) ?? 0,
  });

  return categories
    .map((category) => {
      const children = category.children.map(node).filter((child) => includeEmpty || child.count > 0);
      const own = published.get(category.id) ?? 0;
      return {
        ...node(category),
        showOnHome: category.showOnHome,
        count: own + children.reduce((sum, child) => sum + child.count, 0),
        children,
      };
    })
    .filter((category) => includeEmpty || category.count > 0);
}
