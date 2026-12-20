import { Injectable } from '@nestjs/common';
import { visibleCategoryWhere } from '../categories/category-visibility.js';
import { type Locale, localized } from '../common/locale.js';
import { categoryWords, escapeLike, searchTokens } from '../common/search.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ProductStatus } from '../generated/prisma/enums.js';
import { thumbnailUrl } from '../media/media.views.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CatalogService, cardSelect } from '../products/catalog.service.js';
import { StorageService } from '../storage/storage.service.js';
import { PopularQueriesService } from './popular-queries.service.js';
import { rankByRelevance } from './search-rank.js';
import type { SearchQuery } from './search.schemas.js';

/** Saytda ko'rinadigan mahsulot: nashr etilgan va kategoriyasi (otasi ham) ko'rinadi. Qoralama va yashirilgan — yo'q */
const VISIBLE: Prisma.ProductWhereInput = { status: ProductStatus.PUBLISHED, category: visibleCategoryWhere };

const candidateSelect = {
  id: true,
  sku: true,
  nameUz: true,
  nameRu: true,
  orderCount: true,
  viewCount: true,
  publishedAt: true,
  effectivePrice: true,
  salePrice: true,
  categoryId: true,
} satisfies Prisma.ProductSelect;
type Candidate = Prisma.ProductGetPayload<{ select: typeof candidateSelect }>;

/** Xato yozilgan so'z (trigram) — shu o'xshashlikdan past bo'lsa topilmadi deb olinadi */
const FUZZY_THRESHOLD = 0.45;
const FUZZY_LIMIT = 300;
const SUGGEST_PRODUCTS = 6;
const SUGGEST_CATEGORIES = 3;

/**
 * Mahsulot qidiruvi (BE-15): nom (uz/ru), artikul, brend, qidiruv so'zlari (`search_text`) va kategoriya nomi yoki qidiruv so'zlari
 * (uz/ru, ota kategoriya ham). Kalit — `search_key()` (lotin/kirill, apostroflarga chidamli), har bir so'z topilishi kerak
 * (tartibi muhim emas): mahsulotda yoki kategoriyasida.
 * Hech narsa topilmasa — xato yozilgan so'zlarga yaqinlari (trigram).
 */
@Injectable()
export class ProductSearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly catalog: CatalogService,
    private readonly popular: PopularQueriesService,
  ) {}

  /** Mos mahsulotlar, mosligi bo'yicha tartibda; `fuzzy` — aniq topilmadi, yaqinlari */
  async candidates(query: string): Promise<{ tokens: string[]; items: Candidate[]; fuzzy: boolean }> {
    const tokens = searchTokens(query);
    if (!tokens.length) return { tokens, items: [], fuzzy: false };
    // Artikul tiresiz yozilsa ham («nf1042» → NF-1042)
    const bySku =
      tokens.length === 1
        ? await this.prisma.$queryRaw<{ id: number }[]>`SELECT id FROM products WHERE replace(search_key(sku), ' ', '') = ${tokens[0]}`
        : [];
    // So'z mahsulot nomida yoki kategoriyasi nomida bo'lsa ham mos: «kiyim», «одежда» → Kiyim (bolalari bilan) mahsulotlari
    const byCategory = await this.categoriesByToken(tokens);
    const tokenWhere = (token: string): Prisma.ProductWhereInput => {
      const inName: Prisma.ProductWhereInput = { searchText: { contains: escapeLike(token) } };
      const categoryIds = byCategory.get(token);
      return categoryIds ? { OR: [inName, { categoryId: { in: categoryIds } }] } : inName;
    };
    const strict = await this.prisma.product.findMany({
      where: {
        ...VISIBLE,
        OR: [{ AND: tokens.map(tokenWhere) }, ...(bySku.length ? [{ id: { in: bySku.map((row) => row.id) } }] : [])],
      },
      select: candidateSelect,
    });
    if (strict.length) return { tokens, items: rankByRelevance(strict, tokens), fuzzy: false };
    // Qisqa so'z (1–2 harf) uchun o'xshashlik ma'nosiz
    if (tokens.some((token) => token.length < 3)) return { tokens, items: [], fuzzy: false };

    const similar = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT p.id FROM products p
      CROSS JOIN LATERAL (SELECT min(word_similarity(t, p.search_text)) AS score FROM unnest(${tokens}::text[]) AS t) s
      WHERE p.status = 'PUBLISHED' AND s.score >= ${FUZZY_THRESHOLD}
      ORDER BY s.score DESC, p.order_count DESC, p.id DESC
      LIMIT ${FUZZY_LIMIT}`;
    if (!similar.length) return { tokens, items: [], fuzzy: false };
    const found = await this.prisma.product.findMany({ where: { ...VISIBLE, id: { in: similar.map((row) => row.id) } }, select: candidateSelect });
    const order = new Map(similar.map((row, index) => [row.id, index]));
    return { tokens, items: found.sort((a, b) => order.get(a.id)! - order.get(b.id)!), fuzzy: true };
  }

  /** Nechta mahsulot topiladi (mashhur so'rovlar uchun) */
  async count(query: string): Promise<number> {
    return (await this.candidates(query)).items.length;
  }

  /** Natijalar sahifasi: saralash, kategoriya va aksiya filtri, kategoriyalar bo'yicha sonlar */
  async search(query: SearchQuery) {
    const locale = query.lang;
    const text = query.q.trim();
    const { items: ranked, fuzzy } = await this.candidates(text);
    const scope = query.category ? new Set((await this.catalog.categoryBySlug(query.category)).ids) : null;
    const filtered = ranked.filter((item) => (!scope || (item.categoryId !== null && scope.has(item.categoryId))) && (!query.onSale || item.salePrice !== null));
    const sorted = sortBy(filtered, query.sort);
    const pageIds = sorted.slice((query.page - 1) * query.pageSize, query.page * query.pageSize).map((item) => item.id);

    const [cards, facets, popularQueries] = await Promise.all([
      this.cards(pageIds),
      this.categoryFacets(ranked, locale),
      ranked.length ? Promise.resolve(null) : this.popular.top(locale),
    ]);
    return {
      query: text,
      total: sorted.length,
      page: query.page,
      pageSize: query.pageSize,
      /** true — aniq mos yo'q, xato yozilganga yaqinlari ko'rsatildi */
      fuzzy,
      items: pageIds.flatMap((id) => {
        const card = cards.get(id);
        return card ? [this.catalog.cardView(card, locale)] : [];
      }),
      /** Tablar: filtrsiz natijalar ichida kategoriyalar va aksiyadagilar soni */
      facets: { categories: facets, onSale: ranked.filter((item) => item.salePrice !== null).length },
      /** Topilmasa — mashhur so'rovlar (aks holda null) */
      popularQueries,
    };
  }

  /** Yozish paytidagi takliflar: so'rovlar, kategoriyalar, mahsulotlar (rasm, narx). `query` — eski javobni ajratish uchun */
  async suggest(q: string, locale: Locale) {
    const text = q.trim().slice(0, 200);
    const tokens = searchTokens(text);
    if (!tokens.length) return { query: text, queries: await this.popular.top(locale), categories: [], products: [], total: 0, fuzzy: false };

    // 1 ta harf — faqat so'rov va kategoriya (mahsulotlar juda ko'p va tasodifiy)
    const short = tokens.join('').length < 2;
    const [found, categories, queries] = await Promise.all([
      short ? Promise.resolve({ items: [] as Candidate[], fuzzy: false }) : this.candidates(text),
      this.matchingCategories(tokens, locale),
      this.popular.matching(tokens, locale),
    ]);
    const top = found.items.slice(0, SUGGEST_PRODUCTS).map((item) => item.id);
    const cards = await this.cards(top, true);
    return {
      query: text,
      queries,
      categories,
      products: top.flatMap((id) => {
        const card = cards.get(id);
        if (!card) return [];
        const media = card.images[0]?.media;
        return [{ ...this.catalog.cardView(card, locale), sku: card.sku, thumbnailUrl: media ? thumbnailUrl(media, this.storage) : null }];
      }),
      /** «Barcha natijalar (N)» */
      total: found.items.length,
      fuzzy: found.fuzzy,
    };
  }

  private async cards(ids: number[], withSku = false) {
    if (!ids.length) return new Map<number, Prisma.ProductGetPayload<{ select: typeof cardSelect & { sku: true } }>>();
    const rows = await this.prisma.product.findMany({ where: { id: { in: ids } }, select: { ...cardSelect, sku: withSku } });
    return new Map(rows.map((row) => [row.id, row as Prisma.ProductGetPayload<{ select: typeof cardSelect & { sku: true } }>]));
  }

  /** Natijalar qaysi kategoriyalarda (ko'pi tepada) */
  private async categoryFacets(items: Candidate[], locale: Locale) {
    const counts = new Map<number, number>();
    for (const item of items) if (item.categoryId !== null) counts.set(item.categoryId, (counts.get(item.categoryId) ?? 0) + 1);
    if (!counts.size) return [];
    const categories = await this.prisma.category.findMany({ where: { id: { in: [...counts.keys()] } }, select: { id: true, slug: true, nameUz: true, nameRu: true } });
    return categories
      .map((category) => ({ slug: category.slug, name: localized(category.nameUz, category.nameRu, locale), count: counts.get(category.id) ?? 0 }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  /**
   * Har bir so'z uchun — nomida (uz yoki ru) yoki qidiruv so'zlarida shu so'z bilan boshlanadigan so'z bor ko'rinadigan kategoriyalar va ularning bolalari
   * (takliflardagi kategoriya qoidasi bilan bir xil). Mos kategoriya bo'lmasa — so'z ro'yxatda yo'q.
   */
  private async categoriesByToken(tokens: string[]): Promise<Map<string, number[]>> {
    const categories = await this.prisma.category.findMany({ where: visibleCategoryWhere, select: { id: true, parentId: true, nameUz: true, nameRu: true, searchKeywords: true } });
    const words = new Map(categories.map((category) => [category.id, categoryWords(category)]));
    const result = new Map<string, number[]>();
    for (const token of tokens) {
      const matched = new Set(categories.filter((category) => words.get(category.id)!.some((word) => word.startsWith(token))).map((category) => category.id));
      if (!matched.size) continue;
      result.set(
        token,
        categories.filter((category) => matched.has(category.id) || (category.parentId !== null && matched.has(category.parentId))).map((category) => category.id),
      );
    }
    return result;
  }

  /** Nomi (yoki qidiruv so'zlari) so'zlarga mos ko'rinadigan kategoriyalar (har bir so'z biror so'zning boshi), mahsulotlar soni bilan */
  private async matchingCategories(tokens: string[], locale: Locale) {
    const categories = await this.prisma.category.findMany({
      where: visibleCategoryWhere,
      select: { id: true, slug: true, nameUz: true, nameRu: true, searchKeywords: true, parentId: true, parent: { select: { nameUz: true, nameRu: true } } },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
    const matched = categories.filter((category) => {
      const words = categoryWords(category);
      return tokens.every((token) => words.some((word) => word.startsWith(token)));
    });
    if (!matched.length) return [];
    const ids = new Set(matched.map((category) => category.id));
    const childIds = categories.filter((category) => category.parentId !== null && ids.has(category.parentId)).map((category) => category.id);
    const counts = await this.prisma.product.groupBy({
      by: ['categoryId'],
      where: { ...VISIBLE, categoryId: { in: [...ids, ...childIds] } },
      _count: { _all: true },
      orderBy: { categoryId: 'asc' },
    });
    const byCategory = new Map(counts.map((row) => [row.categoryId, (row._count as { _all: number })._all]));
    return matched
      .map((category) => ({
        slug: category.slug,
        name: localized(category.nameUz, category.nameRu, locale),
        /** Ota kategoriya nomi (dizayndagi «Kiyim ›»), ota bo'lsa — null */
        parent: category.parent ? localized(category.parent.nameUz, category.parent.nameRu, locale) : null,
        /** Nashr etilgan mahsulotlar (ota kategoriyada — bolalari bilan) */
        productCount:
          (byCategory.get(category.id) ?? 0) + categories.filter((child) => child.parentId === category.id).reduce((sum, child) => sum + (byCategory.get(child.id) ?? 0), 0),
      }))
      .filter((category) => category.productCount > 0)
      .sort((a, b) => b.productCount - a.productCount)
      .slice(0, SUGGEST_CATEGORIES);
  }
}

function sortBy(items: Candidate[], sort: SearchQuery['sort']): Candidate[] {
  const copy = [...items];
  switch (sort) {
    case 'cheap':
      return copy.sort((a, b) => a.effectivePrice - b.effectivePrice || a.id - b.id);
    case 'expensive':
      return copy.sort((a, b) => b.effectivePrice - a.effectivePrice || b.id - a.id);
    case 'new':
      return copy.sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0) || b.id - a.id);
    case 'relevance':
      return copy;
  }
}
