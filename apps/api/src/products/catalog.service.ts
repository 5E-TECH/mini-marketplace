import { HttpStatus, Injectable } from '@nestjs/common';
import { visibleCategoryWhere } from '../categories/category-visibility.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { type Locale, localized } from '../common/locale.js';
import { EditorService } from '../editor/editor.service.js';
import { SiteImagesService } from '../editor/site-images.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ProductStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ogImageOf, parseVariants, siteImage } from '../media/media.views.js';
import { StorageService } from '../storage/storage.service.js';
import { availabilityOf, discountPercent } from './availability.js';
import type { CatalogQuery } from './product.schemas.js';

/**
 * Ochiq katalog (sayt uchun). Faqat nashr etilgan mahsulotlar.
 * Javoblar ruxsat etilgan maydonlar ro'yxatidan quriladi — tannarx va ichki maydonlar hech qachon chiqmaydi.
 */
export const cardSelect = {
  id: true,
  slug: true,
  nameUz: true,
  nameRu: true,
  price: true,
  salePrice: true,
  saleEndsAt: true,
  stock: true,
  isMadeToOrder: true,
  isNew: true,
  isHit: true,
  category: { select: { slug: true, nameUz: true, nameRu: true } },
  images: { where: { position: 0 }, take: 1, select: { altUz: true, altRu: true, media: { select: { storageKey: true, width: true, height: true, variants: true } } } },
} satisfies Prisma.ProductSelect;

export type CardProduct = Prisma.ProductGetPayload<{ select: typeof cardSelect }>;

const detailSelect = {
  ...cardSelect,
  sku: true,
  brand: true,
  videoUrl: true,
  shortDescriptionUz: true,
  shortDescriptionRu: true,
  descriptionUz: true,
  descriptionRu: true,
  deliveryTermsUz: true,
  deliveryTermsRu: true,
  seoTitleUz: true,
  seoTitleRu: true,
  seoDescriptionUz: true,
  seoDescriptionRu: true,
  publishedAt: true,
  categoryId: true,
  category: {
    select: { slug: true, nameUz: true, nameRu: true, isVisible: true, parent: { select: { slug: true, nameUz: true, nameRu: true, isVisible: true } } },
  },
  images: { orderBy: { position: 'asc' }, select: { altUz: true, altRu: true, media: { select: { storageKey: true, width: true, height: true, variants: true } } } },
  attributes: { orderBy: { position: 'asc' }, select: { nameUz: true, nameRu: true, valueUz: true, valueRu: true } },
  activePromotion: { select: { id: true, nameUz: true, nameRu: true, endsAt: true, showTimer: true, status: true } },
} satisfies Prisma.ProductSelect;

type DetailProduct = Prisma.ProductGetPayload<{ select: typeof detailSelect }>;

export type ProductLookup = { found: ReturnType<CatalogService['detailView']> } | { movedTo: string };

/** Buyurtma sahifasi: mahsulot sotuvda, tugagan yoki sotuvdan olingan (404 emas) */
export type OrderPageLookup =
  | { movedTo: string }
  | { product: ReturnType<CatalogService['detailView']>; productId: number; categoryId: number | null }
  | { unavailable: { slug: string; name: string }; productId: number; categoryId: number | null };

const ORDER: Record<CatalogQuery['sort'], Prisma.ProductOrderByWithRelationInput[]> = {
  popular: [{ orderCount: 'desc' }, { viewCount: 'desc' }, { id: 'desc' }],
  cheap: [{ effectivePrice: 'asc' }, { id: 'asc' }],
  expensive: [{ effectivePrice: 'desc' }, { id: 'desc' }],
  new: [{ publishedAt: 'desc' }, { id: 'desc' }],
  discount: [{ discountPercent: 'desc' }, { effectivePrice: 'asc' }, { id: 'desc' }],
};

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly editor: EditorService,
    private readonly siteImages: SiteImagesService,
  ) {}

  async list(query: CatalogQuery) {
    const locale = query.lang;
    const category = query.category ? await this.categoryBySlug(query.category) : null;

    // Yashirilgan kategoriyadagi mahsulot ro'yxatda chiqmaydi (to'g'ridan-to'g'ri havolada ochiladi)
    const base: Prisma.ProductWhereInput = { status: ProductStatus.PUBLISHED, category: visibleCategoryWhere };
    if (query.inStock) base.OR = [{ stock: { gt: 0 } }, { isMadeToOrder: true }];
    if (query.onSale) base.salePrice = { not: null };
    if (query.promotion) base.activePromotionId = query.promotion;
    if (query.isNew) base.isNew = true;
    if (query.isHit) base.isHit = true;

    const price: Prisma.IntFilter = {};
    if (query.priceFrom !== undefined) price.gte = query.priceFrom;
    if (query.priceTo !== undefined) price.lte = query.priceTo;
    const inCategory: Prisma.ProductWhereInput = category ? { categoryId: { in: category.ids } } : {};
    const where: Prisma.ProductWhereInput = { ...base, ...inCategory, ...(Object.keys(price).length ? { effectivePrice: price } : {}) };
    // «Yana yuklash»: saytda ko'rsatilganlar chiqariladi (ro'yxat va `total`; narx chegaralari va turlar soni — yo'q)
    if (query.exclude?.length) where.id = { notIn: query.exclude };

    const [items, total, priceRange, childCounts] = await Promise.all([
      this.prisma.product.findMany({
        where,
        select: cardSelect,
        orderBy: ORDER[query.sort],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.product.count({ where }),
      // Narx filtri chegaralari: narx filtrisiz
      this.prisma.product.aggregate({ where: { ...base, ...inCategory }, _min: { effectivePrice: true }, _max: { effectivePrice: true } }),
      // «Turi» filtri: tanlangan ota kategoriyaning bolalari va ulardagi mahsulotlar soni
      category?.children.length
        ? this.prisma.product.groupBy({ by: ['categoryId'], where: { ...base, categoryId: { in: category.children.map((child) => child.id) } }, _count: { _all: true }, orderBy: { categoryId: 'asc' } })
        : Promise.resolve([]),
    ]);

    const counts = new Map(childCounts.map((row) => [row.categoryId, (row._count as { _all: number })._all]));
    return {
      items: items.map((item) => this.cardView(item, locale)),
      total,
      page: query.page,
      pageSize: query.pageSize,
      facets: {
        price: { min: priceRange._min.effectivePrice ?? 0, max: priceRange._max.effectivePrice ?? 0 },
        categories: (category?.children ?? []).map((child) => ({
          slug: child.slug,
          name: localized(child.nameUz, child.nameRu, locale),
          count: counts.get(child.id) ?? 0,
        })),
      },
    };
  }

  /**
   * Mahsulot sahifasi. Eski slug bo'lsa — yangisi (`movedTo`, sayt 301 qiladi).
   * Qoralama va yashirilgan mahsulot — 404.
   */
  async bySlug(slug: string, locale: Locale): Promise<ProductLookup> {
    const product = await this.prisma.product.findUnique({ where: { slug }, select: { ...detailSelect, status: true } });
    if (product?.status === ProductStatus.PUBLISHED) {
      return { found: await this.detail(product, locale) };
    }
    if (!product) {
      const redirect = await this.prisma.productSlugRedirect.findUnique({
        where: { slug },
        select: { product: { select: { slug: true, status: true } } },
      });
      if (redirect?.product.status === ProductStatus.PUBLISHED) return { movedTo: redirect.product.slug };
    }
    throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Mahsulot topilmadi');
  }

  /**
   * Reklama buyurtma sahifasi. Qoralama yoki yashirilgan mahsulot — 404 emas, «sotuvda yo'q» (faqat nomi);
   * eski slug — `movedTo`. Mavjud bo'lmagan slug — 404.
   */
  async orderPage(slug: string, locale: Locale): Promise<OrderPageLookup> {
    const product = await this.prisma.product.findUnique({ where: { slug }, select: { ...detailSelect, id: true, status: true } });
    if (!product) {
      const redirect = await this.prisma.productSlugRedirect.findUnique({ where: { slug }, select: { product: { select: { slug: true } } } });
      if (redirect) return { movedTo: redirect.product.slug };
      throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Mahsulot topilmadi');
    }
    if (product.status !== ProductStatus.PUBLISHED) {
      return { unavailable: { slug: product.slug, name: localized(product.nameUz, product.nameRu, locale) }, productId: product.id, categoryId: product.categoryId };
    }
    return { product: await this.detail(product, locale), productId: product.id, categoryId: product.categoryId };
  }

  /**
   * Tugagan yoki sotuvdan olingan mahsulot o'rniga taklif: avval shu kategoriyadan, keyin ommabop;
   * faqat buyurtma qilsa bo'ladiganlari.
   */
  async suggestions(excludeId: number, categoryId: number | null, locale: Locale, limit = 4) {
    const where: Prisma.ProductWhereInput = {
      status: ProductStatus.PUBLISHED,
      id: { not: excludeId },
      category: visibleCategoryWhere,
      OR: [{ stock: { gt: 0 } }, { isMadeToOrder: true }],
    };
    const same = categoryId === null ? [] : await this.prisma.product.findMany({ where: { ...where, categoryId }, select: cardSelect, orderBy: ORDER.popular, take: limit });
    const rest =
      same.length < limit
        ? await this.prisma.product.findMany({
            where: { ...where, id: { notIn: [excludeId, ...same.map((item) => item.id)] } },
            select: cardSelect,
            orderBy: ORDER.popular,
            take: limit - same.length,
          })
        : [];
    return [...same, ...rest].map((item) => this.cardView(item, locale));
  }

  /** O'xshash mahsulotlar: shu kategoriyadan, o'zi va nashr etilmaganlarsiz, ommabop birinchi */
  async similar(slug: string, locale: Locale, limit: number) {
    const product =
      (await this.prisma.product.findFirst({ where: { slug, status: ProductStatus.PUBLISHED }, select: { id: true, categoryId: true } })) ??
      (await this.prisma.productSlugRedirect.findUnique({ where: { slug }, select: { product: { select: { id: true, categoryId: true, status: true } } } }))
        ?.product;
    if (!product || ('status' in product && product.status !== ProductStatus.PUBLISHED)) {
      throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Mahsulot topilmadi');
    }
    if (product.categoryId === null) return { items: [] };

    const items = await this.prisma.product.findMany({
      where: { status: ProductStatus.PUBLISHED, categoryId: product.categoryId, id: { not: product.id }, category: visibleCategoryWhere },
      select: cardSelect,
      orderBy: ORDER.popular,
      take: limit,
    });
    return { items: items.map((item) => this.cardView(item, locale)) };
  }

  cardView(product: CardProduct, locale: Locale) {
    const image = product.images[0];
    return {
      id: product.id,
      slug: product.slug,
      name: localized(product.nameUz, product.nameRu, locale),
      price: product.price,
      salePrice: product.salePrice,
      discountPercent: discountPercent(product.price, product.salePrice),
      saleEndsAt: product.salePrice === null ? null : product.saleEndsAt,
      availability: availabilityOf(product, locale),
      isNew: product.isNew,
      isHit: product.isHit,
      /** `url` — asl rasm (har doim ishlaydi); `sources` — `<picture>` uchun AVIF/WebP srcset (siqilgach) */
      image: image ? { ...siteImage(image.media, this.storage), alt: localized(image.altUz, image.altRu, locale) } : null,
      category: product.category && { slug: product.category.slug, name: localized(product.category.nameUz, product.category.nameRu, locale) },
    };
  }

  /** Mahsulot sahifasi ma'lumoti: tavsif va «To'lov va yetkazish» rasmlari — siqilgan variantlari bilan (FE-12, FE-14) */
  private async detail(product: DetailProduct, locale: Locale) {
    const view = this.detailView(product, locale, await this.defaultDeliveryTerms());
    const [description, terms] = await this.siteImages.attach(view.description, view.deliveryTerms.content);
    return { ...view, description, deliveryTerms: { ...view.deliveryTerms, content: terms } };
  }

  detailView(product: DetailProduct, locale: Locale, defaultTerms: { uz: unknown; ru: unknown } | null) {
    const name = localized(product.nameUz, product.nameRu, locale);
    // Muharrir matni saytga qayta tozalanib beriladi (eski yozuvlar ham); bo'sh matn — null
    const site = (doc: unknown) => this.editor.forSite(doc);
    const ownTerms = localized(site(product.deliveryTermsUz), site(product.deliveryTermsRu), locale);
    const promotion = product.salePrice !== null && product.activePromotion?.status === 'ACTIVE' ? product.activePromotion : null;
    const category = product.category;
    return {
      ...this.cardView(product, locale),
      sku: product.sku,
      brand: product.brand,
      videoUrl: product.videoUrl,
      shortDescription: localized(product.shortDescriptionUz, product.shortDescriptionRu, locale),
      description: localized(site(product.descriptionUz), site(product.descriptionRu), locale),
      /** To'lov va yetkazish: mahsulotning o'z matni yoki (u bo'sh bo'lsa) sozlamalardagi umumiy matn */
      deliveryTerms:
        ownTerms !== null
          ? { source: 'product', content: ownTerms }
          : { source: 'default', content: defaultTerms ? localized(site(defaultTerms.uz), site(defaultTerms.ru), locale) : null },
      images: product.images.map((image) => ({ ...siteImage(image.media, this.storage), alt: localized(image.altUz, image.altRu, locale) ?? name })),
      attributes: product.attributes.map((attribute) => ({
        name: localized(attribute.nameUz, attribute.nameRu, locale),
        value: localized(attribute.valueUz, attribute.valueRu, locale),
      })),
      /** Non ushoqlari: Bosh sahifa › ota › kategoriya (yashirilgan kategoriya ko'rsatilmaydi) */
      breadcrumbs:
        category && category.isVisible && (!category.parent || category.parent.isVisible)
          ? [
              ...(category.parent ? [{ slug: category.parent.slug, name: localized(category.parent.nameUz, category.parent.nameRu, locale) }] : []),
              { slug: category.slug, name: localized(category.nameUz, category.nameRu, locale) },
            ]
          : [],
      promotion: promotion && {
        id: promotion.id,
        name: localized(promotion.nameUz, promotion.nameRu, locale),
        endsAt: promotion.endsAt,
        showTimer: promotion.showTimer,
      },
      seo: {
        title: localized(product.seoTitleUz, product.seoTitleRu, locale) ?? name,
        description: localized(product.seoDescriptionUz, product.seoDescriptionRu, locale) ?? localized(product.shortDescriptionUz, product.shortDescriptionRu, locale),
        /** og:image — asosiy rasmdan 1200×630 (siqish tugaguncha null) */
        ogImage: product.images[0] ? ogImageOf(parseVariants(product.images[0].media.variants), this.storage) : null,
      },
      publishedAt: product.publishedAt,
    };
  }

  /** Filtrdagi kategoriya: eski havola ham qabul qilinadi; yashirilgan — 404 (qidiruv ham ishlatadi) */
  async categoryBySlug(slug: string) {
    const select = {
      id: true,
      isVisible: true,
      parent: { select: { isVisible: true } },
      children: { where: { isVisible: true }, select: { id: true, slug: true, nameUz: true, nameRu: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }] },
    } satisfies Prisma.CategorySelect;
    const category =
      (await this.prisma.category.findUnique({ where: { slug }, select })) ??
      (await this.prisma.categorySlugRedirect.findUnique({ where: { slug }, select: { category: { select } } }))?.category;
    if (!category || !category.isVisible || (category.parent && !category.parent.isVisible)) {
      throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Kategoriya topilmadi');
    }
    return { ids: [category.id, ...category.children.map((child) => child.id)], children: category.children };
  }

  private async defaultDeliveryTerms(): Promise<{ uz: unknown; ru: unknown } | null> {
    const setting = await this.prisma.setting.findUnique({ where: { key: 'deliveryTerms' } });
    const value = setting?.value as { uz?: unknown; ru?: unknown } | undefined;
    return value?.uz ? { uz: value.uz, ru: value.ru ?? null } : null;
  }
}
