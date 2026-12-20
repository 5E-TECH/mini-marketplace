import { createHash } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';
import { thumbnailUrl } from '../media/media.views.js';
import type { StorageService } from '../storage/storage.service.js';
import { availabilityOf, discountPercent } from './availability.js';

export const STATUS_LABELS = { DRAFT: 'Qoralama', PUBLISHED: 'Nashr etilgan', HIDDEN: 'Yashirilgan' } as const;

/** Admin uchun to'liq mahsulot (tahrirlash formasi) */
export const adminProductInclude = {
  category: { select: { id: true, slug: true, nameUz: true, nameRu: true, parent: { select: { id: true, slug: true, nameUz: true } } } },
  images: { orderBy: { position: 'asc' }, include: { media: { select: { id: true, storageKey: true, width: true, height: true, status: true, variants: true } } } },
  attributes: { orderBy: { position: 'asc' } },
  slugRedirects: { select: { slug: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
  activePromotion: { select: { id: true, nameUz: true, endsAt: true, showTimer: true } },
} satisfies Prisma.ProductInclude;

export type AdminProduct = Prisma.ProductGetPayload<{ include: typeof adminProductInclude }>;

/** Admin ro'yxati qatori */
export const adminListSelect = {
  id: true,
  sku: true,
  slug: true,
  nameUz: true,
  nameRu: true,
  status: true,
  price: true,
  salePrice: true,
  effectivePrice: true,
  costPrice: true,
  stock: true,
  isMadeToOrder: true,
  isNew: true,
  isHit: true,
  viewCount: true,
  orderCount: true,
  version: true,
  publishedAt: true,
  updatedAt: true,
  category: { select: { id: true, nameUz: true, parent: { select: { id: true, nameUz: true } } } },
  images: { where: { position: 0 }, take: 1, select: { altUz: true, media: { select: { storageKey: true, width: true, height: true, variants: true } } } },
} satisfies Prisma.ProductSelect;

export type AdminListProduct = Prisma.ProductGetPayload<{ select: typeof adminListSelect }>;

export interface Warning {
  code: string;
  message: string;
}

const categoryPath = (category: { nameUz: string; parent: { nameUz: string } | null } | null) =>
  category ? [category.parent?.nameUz, category.nameUz].filter(Boolean).join(' › ') : null;

export function adminListView(product: AdminListProduct, storage: StorageService) {
  const image = product.images[0];
  return {
    id: product.id,
    sku: product.sku,
    slug: product.slug,
    nameUz: product.nameUz,
    nameRu: product.nameRu,
    status: product.status,
    statusLabel: STATUS_LABELS[product.status],
    category: product.category && { id: product.category.id, name: product.category.nameUz, path: categoryPath(product.category) },
    price: product.price,
    salePrice: product.salePrice,
    effectivePrice: product.effectivePrice,
    discountPercent: discountPercent(product.price, product.salePrice),
    costPrice: product.costPrice,
    stock: product.stock,
    isMadeToOrder: product.isMadeToOrder,
    availability: availabilityOf(product),
    isNew: product.isNew,
    isHit: product.isHit,
    viewCount: product.viewCount,
    orderCount: product.orderCount,
    image: image
      ? { url: storage.publicUrl(image.media.storageKey), thumbnailUrl: thumbnailUrl(image.media, storage), alt: image.altUz, width: image.media.width, height: image.media.height }
      : null,
    version: product.version,
    publishedAt: product.publishedAt,
    updatedAt: product.updatedAt,
  };
}

export function adminProductView(product: AdminProduct, storage: StorageService, warnings: Warning[] = []) {
  const { searchText: _searchText, category, images, attributes, slugRedirects, activePromotion, ...fields } = product;
  return {
    ...fields,
    statusLabel: STATUS_LABELS[product.status],
    discountPercent: discountPercent(product.price, product.salePrice),
    availability: availabilityOf(product),
    category: category && { id: category.id, slug: category.slug, name: category.nameUz, path: categoryPath(category) },
    images: images.map((image) => ({
      mediaId: image.mediaId,
      position: image.position,
      url: storage.publicUrl(image.media.storageKey),
      thumbnailUrl: thumbnailUrl(image.media, storage),
      width: image.media.width,
      height: image.media.height,
      /** PENDING — WebP/AVIF tayyorlanmoqda (asl rasm ko'rinadi), READY, FAILED */
      status: image.media.status,
      altUz: image.altUz,
      altRu: image.altRu,
    })),
    attributes: attributes.map(({ nameUz, nameRu, valueUz, valueRu }) => ({ nameUz, nameRu, valueUz, valueRu })),
    /** Eski havolalar — saytda yangisiga 301 bilan o'tadi */
    oldSlugs: slugRedirects.map((redirect) => redirect.slug),
    activePromotion,
    /** Reklama havolasi uchun (ADM-05, ADM-12) */
    links: {
      productPage: { uz: `/uz/product/${product.slug}`, ru: `/ru/product/${product.slug}` },
      orderPage: { uz: `/uz/order/${product.slug}`, ru: `/ru/order/${product.slug}` },
    },
    warnings,
  };
}

/** Tannarxdan past narx — admin ogohlantiriladi (TZ 5-bo'lim, ADM-05 TC6) */
export function priceWarnings(product: { price: number; salePrice: number | null; costPrice: number | null }): Warning[] {
  const warnings: Warning[] = [];
  if (product.costPrice === null) return warnings;
  if (product.price < product.costPrice) {
    warnings.push({ code: 'PRICE_BELOW_COST', message: 'Narx tannarxdan past' });
  }
  if (product.salePrice !== null && product.salePrice < product.costPrice) {
    warnings.push({ code: 'SALE_BELOW_COST', message: 'Chegirmali narx tannarxdan past' });
  }
  return warnings;
}

const docMarker = (doc: unknown) =>
  doc === null || doc === undefined ? null : `matn #${createHash('sha1').update(JSON.stringify(doc)).digest('hex').slice(0, 8)}`;

/** Jurnal uchun holat: katta matnlar o'rniga qisqa belgi (o'zgargani ko'rinadi, jurnal shishmaydi) */
export function auditSnapshot(product: AdminProduct) {
  return {
    nameUz: product.nameUz,
    nameRu: product.nameRu,
    sku: product.sku,
    slug: product.slug,
    status: product.status,
    categoryId: product.categoryId,
    price: product.price,
    salePrice: product.salePrice,
    costPrice: product.costPrice,
    stock: product.stock,
    isMadeToOrder: product.isMadeToOrder,
    isNew: product.isNew,
    isHit: product.isHit,
    brand: product.brand,
    videoUrl: product.videoUrl,
    shortDescriptionUz: product.shortDescriptionUz,
    shortDescriptionRu: product.shortDescriptionRu,
    descriptionUz: docMarker(product.descriptionUz),
    descriptionRu: docMarker(product.descriptionRu),
    deliveryTermsUz: docMarker(product.deliveryTermsUz),
    deliveryTermsRu: docMarker(product.deliveryTermsRu),
    seoTitleUz: product.seoTitleUz,
    seoTitleRu: product.seoTitleRu,
    seoDescriptionUz: product.seoDescriptionUz,
    seoDescriptionRu: product.seoDescriptionRu,
    searchKeywords: product.searchKeywords,
    attributes: product.attributes.map((attribute) => `${attribute.nameUz}: ${attribute.valueUz}`),
    images: product.images.map((image) => image.mediaId),
  };
}
