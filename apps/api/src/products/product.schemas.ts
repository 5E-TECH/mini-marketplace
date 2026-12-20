import { z } from 'zod';
import { SLUG_PATTERN } from '../common/slug.js';
import { editorContent } from '../editor/editor-content.schema.js';

/** Bo'sh satr → null («o'chirish» ma'nosida) */
const text = (max: number, message?: string) =>
  z
    .string()
    .trim()
    .max(max, message ?? `Koʻpi bilan ${max} belgi`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

const money = z
  .number({ error: 'Narx son boʻlishi kerak' })
  .int('Butun son (soʻm) boʻlishi kerak')
  .min(0, 'Manfiy boʻlmasligi kerak')
  .max(2_000_000_000, 'Juda katta qiymat');

/** Muharrir (TipTap) hujjati yoki HTML. Saqlashdan oldin tozalanadi (BE-13, docs/editor.md); bo'sh matn — null */
const editorDoc = editorContent.nullable().optional();

const attribute = z.strictObject({
  nameUz: z.string().trim().min(1, 'Xususiyat nomini kiriting').max(100),
  nameRu: text(100),
  valueUz: z.string().trim().min(1, 'Qiymatini kiriting').max(300),
  valueRu: text(300),
});

const image = z.strictObject({
  mediaId: z.number().int().positive(),
  altUz: text(200),
  altRu: text(200),
});

export const SKU_PATTERN = /^[A-Z0-9][A-Z0-9._/-]{0,63}$/;

const fields = {
  nameUz: z.string().trim().min(1, 'Nomini kiriting').max(200, 'Koʻpi bilan 200 belgi'),
  nameRu: text(200),
  /** Bo'sh bo'lsa avtomatik: NF-1001, NF-1002… */
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(SKU_PATTERN, 'Artikul: lotin harflari, raqamlar va - . _ / (64 belgigacha)')
    .optional(),
  /** Bo'sh bo'lsa nomdan yasaladi */
  slug: z.string().trim().toLowerCase().max(200).regex(SLUG_PATTERN, 'Havola: kichik lotin harflari, raqamlar va tire').optional(),
  categoryId: z.number().int().positive().nullable().optional(),
  shortDescriptionUz: text(160, 'Qisqa tavsif koʻpi bilan 160 belgi'),
  shortDescriptionRu: text(160, 'Qisqa tavsif koʻpi bilan 160 belgi'),
  descriptionUz: editorDoc,
  descriptionRu: editorDoc,
  /** null — sozlamalardagi umumiy matn */
  deliveryTermsUz: editorDoc,
  deliveryTermsRu: editorDoc,
  brand: text(100),
  videoUrl: z
    .url({ protocol: /^https?$/, error: 'Havola http(s):// bilan boshlanishi kerak' })
    .max(500)
    .nullable()
    .optional(),
  price: money,
  costPrice: money.nullable().optional(),
  stock: z.number().int('Butun son').min(0, 'Qoldiq manfiy boʻlmaydi').max(1_000_000).optional(),
  isMadeToOrder: z.boolean().optional(),
  isNew: z.boolean().optional(),
  isHit: z.boolean().optional(),
  seoTitleUz: text(200),
  seoTitleRu: text(200),
  seoDescriptionUz: text(500),
  seoDescriptionRu: text(500),
  /** Qidiruv so'zlari (sinonimlar, vergul bilan): saytda ko'rinmaydi, `search_text` ga qo'shiladi (trigger) */
  searchKeywords: text(500),
  attributes: z.array(attribute).max(50, 'Koʻpi bilan 50 ta xususiyat').optional(),
  /** Tartibi — saytdagi tartib, birinchisi asosiy rasm */
  images: z.array(image).max(10, 'Koʻpi bilan 10 ta rasm').optional(),
};

export const productStatus = z.enum(['DRAFT', 'PUBLISHED', 'HIDDEN'], { error: 'Holat: DRAFT, PUBLISHED yoki HIDDEN' });

export const createProductSchema = z.strictObject({ ...fields, status: productStatus.optional() });
export type CreateProductBody = z.infer<typeof createProductSchema>;

export const updateProductSchema = z.strictObject({
  /** Tahrirlash boshlangandagi versiya: boshqa admin orada saqlagan bo'lsa — 409 */
  version: z.number({ error: 'version majburiy' }).int().positive(),
  ...z.object(fields).partial().shape,
  status: productStatus.optional(),
});
export type UpdateProductBody = z.infer<typeof updateProductSchema>;

export const productDraftSchema = z.strictObject({
  /** Formaning avtosaqlangan holati (istalgan JSON) */
  data: z.record(z.string(), z.unknown()),
});
export type ProductDraftBody = z.infer<typeof productDraftSchema>;

export const bulkActionSchema = z
  .strictObject({
    ids: z.array(z.number().int().positive()).min(1, 'Kamida bitta mahsulot tanlang').max(500),
    action: z.enum(['publish', 'hide', 'draft', 'delete', 'setCategory'], { error: 'Amal: publish, hide, draft, delete yoki setCategory' }),
    categoryId: z.number().int().positive().optional(),
  })
  .refine((body) => body.action !== 'setCategory' || body.categoryId !== undefined, {
    path: ['categoryId'],
    message: 'Kategoriyani tanlang',
  });
export type BulkActionBody = z.infer<typeof bulkActionSchema>;

const bool = z.enum(['true', 'false', '1', '0']).transform((value) => value === 'true' || value === '1');

const adminFilterShape = {
  q: z.string().trim().min(1).max(100).optional(),
  status: productStatus.optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  stock: z.enum(['in', 'low', 'out']).optional(),
  onSale: bool.optional(),
  sort: z.enum(['updated', 'new', 'name', 'price_asc', 'price_desc', 'stock', 'views']).default('updated'),
};

export const adminExportSchema = z.strictObject(adminFilterShape);
export type AdminProductFilter = z.infer<typeof adminExportSchema>;

export const adminListSchema = z.strictObject({
  ...adminFilterShape,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type AdminProductListQuery = z.infer<typeof adminListSchema>;

export const productIdSchema = z.coerce.number().int().positive();

// ───────────── Ochiq katalog ─────────────

const lang = z.enum(['uz', 'ru']).default('uz');

/** «Yana yuklash» da ro'yxatdan chiqariladigan id'lar ko'pi bilan (so'rov manzili uzun bo'lib ketmasin) */
export const CATALOG_EXCLUDE_MAX = 500;

export const catalogQuerySchema = z
  .strictObject({
    lang,
    /** Kategoriya slugi; ota kategoriya — bolalari bilan */
    category: z.string().trim().toLowerCase().max(120).optional(),
    priceFrom: z.coerce.number().int().min(0).optional(),
    priceTo: z.coerce.number().int().min(0).optional(),
    inStock: bool.optional(),
    onSale: bool.optional(),
    /** Bitta aksiya mahsulotlari (Aksiyalar sahifasi) */
    promotion: z.coerce.number().int().positive().optional(),
    isNew: bool.optional(),
    isHit: bool.optional(),
    /** discount — eng katta chegirma (aksiyalar sahifasi) */
    sort: z.enum(['popular', 'cheap', 'expensive', 'new', 'discount']).default('popular'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(60).default(24),
    /**
     * Saytda allaqachon ko'rsatilgan mahsulotlar (`12,5,7`): ro'yxatdan (va `total` dan) chiqariladi, `facets` ga
     * ta'sir qilmaydi. «Yana yuklash» shu bilan keyingi mahsulotlarni oladi — tartib sahifalar orasida o'zgarsa
     * ham (ommabop: buyurtma soni har buyurtmada oshadi) mahsulot tushib qolmaydi va takrorlanmaydi.
     */
    exclude: z
      .string()
      .trim()
      .regex(/^\d{1,10}(,\d{1,10})*$/, 'Mahsulot idʼlari vergul bilan: 12,5,7')
      .transform((value) => [...new Set(value.split(',').map(Number))])
      .pipe(z.array(z.number().int().positive().max(2_147_483_647)).max(CATALOG_EXCLUDE_MAX, `Koʻpi bilan ${CATALOG_EXCLUDE_MAX} ta mahsulot`))
      .optional(),
  })
  .refine((query) => query.priceFrom === undefined || query.priceTo === undefined || query.priceFrom <= query.priceTo, {
    path: ['priceTo'],
    message: '«gacha» narxi «dan» narxidan kichik boʻlmasligi kerak',
  });
export type CatalogQuery = z.infer<typeof catalogQuerySchema>;

export const langQuerySchema = z.object({ lang }).loose();
export type LangQuery = z.infer<typeof langQuerySchema>;

export const similarQuerySchema = z.object({ lang, limit: z.coerce.number().int().min(1).max(20).default(8) }).loose();
export type SimilarQuery = z.infer<typeof similarQuerySchema>;

export const slugParamSchema = z.string().trim().toLowerCase().min(1).max(200);
