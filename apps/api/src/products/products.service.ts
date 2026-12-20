import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { AppException, ErrorCode, type FieldError } from '../common/errors.js';
import { escapeLike, searchTokens } from '../common/search.js';
import { slugify } from '../common/slug.js';
import { inBatches, streamXlsx } from '../common/xlsx.js';
import { EditorService } from '../editor/editor.service.js';
import { PRODUCT_DOC_FIELDS } from '../editor/shared-blocks.js';
import { type ProductDocs, TemplatesService } from '../editor/templates.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { ProductStatus } from '../generated/prisma/enums.js';
import { foldersInContent, MediaCleanupService } from '../media/media-cleanup.service.js';
import { LowStockService } from '../notifications/low-stock.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { salePriceFor } from '../promotions/discount.js';
import { PromotionEngine } from '../promotions/promotion-engine.js';
import { StorageService } from '../storage/storage.service.js';
import { LOW_STOCK_LABEL_AT } from './availability.js';
import type {
  AdminProductFilter,
  AdminProductListQuery,
  BulkActionBody,
  CreateProductBody,
  UpdateProductBody,
} from './product.schemas.js';
import {
  type AdminProduct,
  adminListSelect,
  adminListView,
  adminProductInclude,
  adminProductView,
  auditSnapshot,
  priceWarnings,
  STATUS_LABELS,
} from './product.views.js';

type Tx = Prisma.TransactionClient;

export const ProductErrorCode = {
  SkuTaken: 'SKU_TAKEN',
  SlugTaken: 'SLUG_TAKEN',
  VersionConflict: 'VERSION_CONFLICT',
  NotPublishable: 'NOT_PUBLISHABLE',
} as const;

const EXPORT_LIMIT = 20_000;

const notFound = () => new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Mahsulot topilmadi');

/** Tozalangan body'dagi muharrir maydonlari (berilganlari) */
const docsOf = (body: Partial<CreateProductBody>): ProductDocs =>
  Object.fromEntries(PRODUCT_DOC_FIELDS.filter((field) => body[field] !== undefined).map((field) => [field, body[field]])) as ProductDocs;

/** JSON ustunni bo'shatish uchun SQL NULL */
const json = (value: unknown) => (value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue | undefined));

/** Nashr qilish uchun majburiy maydonlar */
export function publishErrors(product: { nameUz: string; categoryId: number | null; price: number }): FieldError[] {
  const errors: FieldError[] = [];
  if (!product.nameUz.trim()) errors.push({ field: 'nameUz', message: 'Nomini kiriting' });
  if (product.categoryId === null) errors.push({ field: 'categoryId', message: 'Nashr uchun kategoriya tanlang' });
  if (product.price <= 0) errors.push({ field: 'price', message: 'Nashr uchun narx 0 dan katta boʻlishi kerak' });
  return errors;
}

const notPublishable = (fields: FieldError[]) =>
  new AppException(HttpStatus.BAD_REQUEST, ProductErrorCode.NotPublishable, 'Nashr qilish uchun majburiy maydonlar toʻldirilmagan', fields);

/**
 * Admin uchun mahsulotlar: CRUD, holatlar, nusxa, ommaviy amallar, Excel.
 * Har bir o'zgarish jurnalga (BE-04) o'sha tranzaksiya ichida yoziladi.
 */
@Injectable()
export class ProductsService {
  private readonly logger = new Logger('Mahsulotlar');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly engine: PromotionEngine,
    private readonly lowStock: LowStockService,
    private readonly mediaCleanup: MediaCleanupService,
    private readonly editor: EditorService,
    private readonly templates: TemplatesService,
  ) {}

  // ───────────── O'qish ─────────────

  async list(query: AdminProductListQuery) {
    const { page, pageSize, sort, status, ...filter } = query;
    const base = await this.whereOf(filter);
    const where: Prisma.ProductWhereInput = { ...base, ...(status ? { status } : {}) };

    const [items, total, byStatus] = await this.prisma.$transaction([
      this.prisma.product.findMany({ where, select: adminListSelect, orderBy: this.orderOf(sort), skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.product.count({ where }),
      // «Hammasi / Nashr / Qoralama / Yashirilgan» tablari — holat filtrisiz sonlar
      this.prisma.product.groupBy({ by: ['status'], where: base, _count: { _all: true }, orderBy: { status: 'asc' } }),
    ]);
    const counts = Object.fromEntries(byStatus.map((row) => [row.status, (row._count as { _all: number })._all]));
    return {
      items: items.map((item) => adminListView(item, this.storage)),
      total,
      page,
      pageSize,
      statusCounts: {
        all: Object.values(counts).reduce((sum, count) => sum + count, 0),
        DRAFT: counts.DRAFT ?? 0,
        PUBLISHED: counts.PUBLISHED ?? 0,
        HIDDEN: counts.HIDDEN ?? 0,
      },
    };
  }

  async get(id: number) {
    const product = await this.prisma.product.findUnique({ where: { id }, include: adminProductInclude });
    if (!product) throw notFound();
    return adminProductView(product, this.storage, priceWarnings(product));
  }

  // ───────────── Yozish ─────────────

  async create(input: CreateProductBody) {
    // Muharrir matni: XSS tozalash, HTML → hujjat (BE-13)
    const body = this.editor.cleanFields(input, PRODUCT_DOC_FIELDS, { sharedBlocks: true });
    const product = await this.write(async (tx) => {
      if (body.categoryId) await this.assertCategory(tx, body.categoryId);
      if (body.images?.length) await this.assertMedia(tx, body.images.map((image) => image.mediaId));

      const status = body.status ?? ProductStatus.DRAFT;
      if (status === ProductStatus.PUBLISHED) {
        const errors = publishErrors({ nameUz: body.nameUz, categoryId: body.categoryId ?? null, price: body.price });
        if (errors.length) throw notPublishable(errors);
      }

      const sku = body.sku ?? (await this.nextSku(tx));
      if (await tx.product.findUnique({ where: { sku }, select: { id: true } })) throw this.skuTaken();
      const slug = await this.allocateSlug(tx, body.slug ?? body.nameUz, undefined, body.slug !== undefined);
      // Umumiy bloklar — shablonning joriy matni bilan
      const shared = await this.templates.fillProduct(tx, docsOf(body));

      const created = await tx.product.create({
        data: {
          ...this.scalarData({ ...body, ...shared.docs } as Partial<CreateProductBody>),
          sku,
          slug,
          status,
          price: body.price,
          publishedAt: status === ProductStatus.PUBLISHED ? new Date() : null,
          attributes: body.attributes?.length ? { create: body.attributes.map((attribute, position) => ({ ...attribute, position })) } : undefined,
          images: body.images?.length ? { create: body.images.map((image, position) => ({ ...image, position })) } : undefined,
        },
        include: adminProductInclude,
      });
      await this.templates.syncUsages(tx, created.id, shared.used);
      await this.audit.recordChange(
        { action: 'product.create', section: 'product', entityId: created.id, entityLabel: created.nameUz, before: {}, after: auditSnapshot(created) },
        tx,
      );
      return created;
    });
    // Kategoriya aksiyasi yangi mahsulotga ham tegadi (TC6)
    await this.engine.recalculate([product.id]);
    return this.get(product.id);
  }

  async update(id: number, input: UpdateProductBody) {
    const body = this.editor.cleanFields(input, PRODUCT_DOC_FIELDS, { sharedBlocks: true });
    let stockBefore = 0;
    const updated = await this.write(async (tx) => {
      const before = await tx.product.findUnique({ where: { id }, include: adminProductInclude });
      if (!before) throw notFound();
      stockBefore = before.stock;
      if (before.version !== body.version) throw this.conflict(before);
      // Umumiy bloklar: shablonning joriy matni (ochiq formadagi eski nusxa emas). Mahsulot qatoriga tegishdan
      // OLDIN — shablon o'zgartirish tranzaksiyasi bilan qulflar bir tartibda olinadi (deadlock bo'lmaydi)
      const shared = await this.templates.fillProduct(tx, docsOf(body), before);
      await this.templates.syncUsages(tx, id, shared.used);

      if (body.categoryId) await this.assertCategory(tx, body.categoryId);
      if (body.images?.length) await this.assertMedia(tx, body.images.map((image) => image.mediaId));

      const merged = {
        nameUz: body.nameUz ?? before.nameUz,
        categoryId: body.categoryId === undefined ? before.categoryId : body.categoryId,
        price: body.price ?? before.price,
      };
      const status = body.status ?? before.status;
      if (status === ProductStatus.PUBLISHED) {
        const errors = publishErrors(merged);
        if (errors.length) throw notPublishable(errors);
      }

      // Artikul
      if (body.sku && body.sku !== before.sku) {
        if (await tx.product.findUnique({ where: { sku: body.sku }, select: { id: true } })) throw this.skuTaken();
      }

      // Havola: aniq berilgan bo'lsa — o'sha; nom o'zgarsa — yangi nomdan
      let slug = before.slug;
      if (body.slug !== undefined && body.slug !== before.slug) {
        slug = await this.allocateSlug(tx, body.slug, id, true);
      } else if (body.slug === undefined && body.nameUz !== undefined && body.nameUz !== before.nameUz) {
        slug = await this.allocateSlug(tx, body.nameUz, id, false);
      }
      if (slug !== before.slug) await this.moveSlug(tx, id, before.slug, slug, before.publishedAt !== null);

      if (body.attributes) {
        await tx.productAttribute.deleteMany({ where: { productId: id } });
        await tx.productAttribute.createMany({ data: body.attributes.map((attribute, position) => ({ ...attribute, productId: id, position })) });
      }
      if (body.images) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({ data: body.images.map((image, position) => ({ ...image, productId: id, position })) });
      }

      const sale = await this.saleAfterPriceChange(tx, before, body.price);

      const after = await tx.product
        .update({
          // Versiya sharti: oradagi parallel saqlash ham ushlanadi
          where: { id, version: body.version },
          data: {
            ...this.scalarData({ ...body, ...shared.docs } as Partial<CreateProductBody>),
            ...(body.price !== undefined ? { price: body.price } : {}),
            ...sale,
            ...(body.sku ? { sku: body.sku } : {}),
            slug,
            status,
            publishedAt: status === ProductStatus.PUBLISHED ? (before.publishedAt ?? new Date()) : before.publishedAt,
            // Saqlangach avtosaqlangan qoralama kerak emas
            draft: Prisma.DbNull,
            draftSavedAt: null,
            version: { increment: 1 },
          },
          include: adminProductInclude,
        })
        .catch((error: unknown) => {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw this.conflict(before);
          throw error;
        });

      await this.audit.recordChange(
        { action: 'product.update', section: 'product', entityId: id, entityLabel: after.nameUz, before: auditSnapshot(before), after: auditSnapshot(after) },
        tx,
      );
      return after;
    });
    // Narx yoki kategoriya o'zgarsa — eng katta chegirma qayta tanlanadi
    await this.engine.recalculate([id]);
    // Qo'lda kamaytirilib chegaradan tushsa — guruhga «qoldiq kam»; to'ldirilsa — belgi tozalanadi
    if (updated.stock !== stockBefore) {
      await this.lowStock.afterStockChange([id], { notify: updated.stock < stockBefore, reason: 'qoldiq qoʻlda oʻzgartirildi' });
    }
    return this.get(id);
  }

  /** Avtosaqlash: nashr etilgan ma'lumotga tegmaydi, versiyani oshirmaydi, jurnalga yozilmaydi. */
  async saveDraft(id: number, input: Record<string, unknown>) {
    // Forma ichidagi muharrir maydonlari ham tozalanadi (admin panelda qayta ochiladi)
    const data = this.editor.cleanDraft(input, PRODUCT_DOC_FIELDS, { sharedBlocks: true });
    const draftSavedAt = new Date();
    const { count } = await this.prisma.product.updateMany({
      where: { id },
      data: { draft: data as Prisma.InputJsonValue, draftSavedAt },
    });
    if (!count) throw notFound();
    return { draftSavedAt };
  }

  /** Nusxa: yangi qoralama, yangi artikul va havola, rasmlar va xususiyatlar bilan. */
  async duplicate(id: number) {
    const copy = await this.write(async (tx) => {
      const source = await tx.product.findUnique({ where: { id }, include: adminProductInclude });
      if (!source) throw notFound();

      const nameUz = `${source.nameUz} (nusxa)`.slice(0, 200);
      const nameRu = source.nameRu ? `${source.nameRu} (копия)`.slice(0, 200) : null;
      const sku = await this.copySku(tx, source.sku);
      const slug = await this.allocateSlug(tx, nameUz, undefined, false);

      const created = await tx.product.create({
        data: {
          sku,
          slug,
          nameUz,
          nameRu,
          status: ProductStatus.DRAFT,
          categoryId: source.categoryId,
          shortDescriptionUz: source.shortDescriptionUz,
          shortDescriptionRu: source.shortDescriptionRu,
          descriptionUz: json(source.descriptionUz),
          descriptionRu: json(source.descriptionRu),
          deliveryTermsUz: json(source.deliveryTermsUz),
          deliveryTermsRu: json(source.deliveryTermsRu),
          brand: source.brand,
          videoUrl: source.videoUrl,
          price: source.price,
          costPrice: source.costPrice,
          stock: source.stock,
          isMadeToOrder: source.isMadeToOrder,
          isNew: source.isNew,
          isHit: source.isHit,
          seoTitleUz: source.seoTitleUz,
          seoTitleRu: source.seoTitleRu,
          seoDescriptionUz: source.seoDescriptionUz,
          seoDescriptionRu: source.seoDescriptionRu,
          searchKeywords: source.searchKeywords,
          attributes: {
            create: source.attributes.map(({ nameUz: n, nameRu: nr, valueUz, valueRu }, position) => ({ nameUz: n, nameRu: nr, valueUz, valueRu, position })),
          },
          images: { create: source.images.map(({ mediaId, altUz, altRu, position }) => ({ mediaId, altUz, altRu, position })) },
        },
        include: adminProductInclude,
      });
      // Nusxadagi umumiy bloklar ham kuzatiladi (shablon o'zgarsa nusxa ham yangilanadi)
      await this.templates.syncUsages(tx, created.id, (await this.templates.fillProduct(tx, {}, source)).used);
      await this.audit.record(
        {
          action: 'product.duplicate',
          section: 'product',
          entityId: created.id,
          entityLabel: created.nameUz,
          changes: { source: `${source.nameUz} (${source.sku})`, sku: created.sku },
        },
        tx,
      );
      return created;
    });
    await this.engine.recalculate([copy.id]);
    return this.get(copy.id);
  }

  /** O'chirish: buyurtma tarixi qoladi (qatorlarda nom, artikul, narx saqlangan). */
  async remove(id: number) {
    const removed = await this.write(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id },
        select: { id: true, nameUz: true, sku: true, descriptionUz: true, descriptionRu: true, deliveryTermsUz: true, deliveryTermsRu: true, draft: true, images: { select: { mediaId: true } } },
      });
      if (!product) throw notFound();
      await tx.product.delete({ where: { id } });
      await this.audit.record({ action: 'product.delete', section: 'product', entityId: id, entityLabel: product.nameUz, changes: { sku: product.sku } }, tx);
      return product;
    });
    // Rasmlari va tavsifidagi fayllar — boshqa joyda (nusxa olingan mahsulot, sahifa) ishlatilmasa o'chiriladi
    const folders = foldersInContent(removed.descriptionUz, removed.descriptionRu, removed.deliveryTermsUz, removed.deliveryTermsRu, removed.draft);
    await this.mediaCleanup
      .afterProductDeleted(
        removed.images.map((image) => image.mediaId),
        folders,
      )
      .catch((error: Error) => this.logger.warn(`#${id} mahsulot rasmlari tozalanmadi (kunlik tozalash qayta koʻradi): ${error.message}`));
  }

  /**
   * Ommaviy amal: har bir mahsulot alohida (o'z tranzaksiyasi va jurnal yozuvi bilan).
   * Bittasi xato bo'lsa qolganlari bajariladi, xatolari esa qaysi mahsulot ekani bilan qaytadi.
   */
  async bulk(body: BulkActionBody) {
    if (body.action === 'setCategory') await this.assertCategory(this.prisma, body.categoryId!);

    const succeeded: number[] = [];
    const failed: { id: number; code: string; message: string; fields?: FieldError[] }[] = [];
    for (const id of new Set(body.ids)) {
      try {
        if (body.action === 'delete') await this.remove(id);
        else await this.applyBulk(id, body);
        succeeded.push(id);
      } catch (error) {
        if (!(error instanceof AppException)) throw error;
        failed.push({ id, code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) });
      }
    }
    // Kategoriya o'zgargan mahsulotlarga kategoriya aksiyalari qayta qo'llanadi
    if (body.action === 'setCategory' && succeeded.length) await this.engine.recalculate(succeeded);
    return { action: body.action, succeeded, failed };
  }

  /** `withCost` — «Tannarx» ustuni (faqat Administratorga; Menejer faylida ustun yo'q) */
  async export(filter: AdminProductFilter, res: Response, { withCost }: { withCost: boolean }) {
    const where = await this.whereOf(filter);
    const finalWhere: Prisma.ProductWhereInput = { ...where, ...(filter.status ? { status: filter.status } : {}) };
    const total = await this.prisma.product.count({ where: finalWhere });
    if (total > EXPORT_LIMIT) {
      throw new AppException(HttpStatus.BAD_REQUEST, 'EXPORT_TOO_LARGE', `Juda koʻp qator (${total}). Filtrni toraytiring`, undefined, {
        total,
        limit: EXPORT_LIMIT,
      });
    }

    const prisma = this.prisma;
    const rows = async function* () {
      const products = inBatches((cursor, take) =>
        prisma.product.findMany({
          where: finalWhere,
          orderBy: { id: 'desc' },
          take,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          select: {
            id: true,
            sku: true,
            nameUz: true,
            nameRu: true,
            slug: true,
            status: true,
            price: true,
            salePrice: true,
            costPrice: withCost,
            stock: true,
            category: { select: { nameUz: true, parent: { select: { nameUz: true } } } },
          },
        }),
      );
      for await (const product of products) {
        yield {
          id: product.id,
          sku: product.sku,
          nameUz: product.nameUz,
          nameRu: product.nameRu,
          category: product.category ? [product.category.parent?.nameUz, product.category.nameUz].filter(Boolean).join(' › ') : '',
          price: product.price,
          salePrice: product.salePrice,
          ...(withCost ? { costPrice: product.costPrice } : {}),
          stock: product.stock,
          status: STATUS_LABELS[product.status],
          slug: product.slug,
        };
      }
    };

    await streamXlsx(res, {
      name: 'mahsulotlar',
      sheetName: 'Mahsulotlar',
      total,
      columns: [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Artikul', key: 'sku', width: 14 },
        { header: 'Nomi (uz)', key: 'nameUz', width: 40 },
        { header: 'Nomi (ru)', key: 'nameRu', width: 40 },
        { header: 'Kategoriya', key: 'category', width: 28 },
        { header: 'Narx, soʻm', key: 'price', width: 14, numFmt: '#,##0' },
        { header: 'Chegirmali narx, soʻm', key: 'salePrice', width: 18, numFmt: '#,##0' },
        ...(withCost ? [{ header: 'Tannarx, soʻm', key: 'costPrice', width: 14, numFmt: '#,##0' }] : []),
        { header: 'Qoldiq', key: 'stock', width: 10 },
        { header: 'Holat', key: 'status', width: 16 },
        { header: 'Havola (slug)', key: 'slug', width: 36 },
      ],
      rows: rows(),
    });
  }

  // ───────────── Ichki ─────────────

  /**
   * Narx o'zgarsa chegirmali narx faol aksiya bo'yicha qayta hisoblanadi
   * (aks holda chegirmali narx asosiy narxdan oshib qolishi mumkin edi).
   */
  private async saleAfterPriceChange(tx: Tx, before: AdminProduct, price: number | undefined): Promise<Prisma.ProductUncheckedUpdateInput> {
    if (price === undefined || price === before.price || before.salePrice === null) return {};
    const promotion = before.activePromotionId
      ? await tx.promotion.findUnique({ where: { id: before.activePromotionId }, select: { type: true, value: true, rounding: true, status: true } })
      : null;
    const salePrice = promotion?.status === 'ACTIVE' ? salePriceFor(price, promotion) : null;
    return salePrice === null ? { salePrice: null, activePromotionId: null, saleEndsAt: null } : { salePrice };
  }

  private async applyBulk(id: number, body: BulkActionBody) {
    await this.write(async (tx) => {
      const before = await tx.product.findUnique({ where: { id }, include: adminProductInclude });
      if (!before) throw notFound();

      let data: Prisma.ProductUncheckedUpdateInput;
      if (body.action === 'setCategory') {
        data = { categoryId: body.categoryId };
      } else {
        const status = { publish: ProductStatus.PUBLISHED, hide: ProductStatus.HIDDEN, draft: ProductStatus.DRAFT }[body.action as 'publish' | 'hide' | 'draft'];
        if (status === ProductStatus.PUBLISHED) {
          const errors = publishErrors(before);
          if (errors.length) throw notPublishable(errors);
        }
        data = { status, publishedAt: status === ProductStatus.PUBLISHED ? (before.publishedAt ?? new Date()) : before.publishedAt };
      }

      const after = await tx.product.update({ where: { id }, data: { ...data, version: { increment: 1 } }, include: adminProductInclude });
      await this.audit.recordChange(
        { action: 'product.update', section: 'product', entityId: id, entityLabel: after.nameUz, before: auditSnapshot(before), after: auditSnapshot(after) },
        tx,
      );
    });
  }

  /** Yozish tranzaksiyasi: artikul/havola to'qnashuvi (parallel yaratish) tushunarli 409 ga aylanadi */
  private async write<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(run);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = JSON.stringify(error.meta ?? {});
        if (target.includes('sku')) throw this.skuTaken();
        if (target.includes('slug')) throw this.slugTaken();
      }
      throw error;
    }
  }

  private scalarData(body: Partial<CreateProductBody>): Prisma.ProductUncheckedUpdateInput & Prisma.ProductUncheckedCreateInput {
    const data: Record<string, unknown> = {};
    const plain = [
      'nameUz',
      'nameRu',
      'categoryId',
      'shortDescriptionUz',
      'shortDescriptionRu',
      'brand',
      'videoUrl',
      'costPrice',
      'stock',
      'isMadeToOrder',
      'isNew',
      'isHit',
      'seoTitleUz',
      'seoTitleRu',
      'seoDescriptionUz',
      'seoDescriptionRu',
      'searchKeywords',
    ] as const;
    for (const key of plain) if (body[key] !== undefined) data[key] = body[key];
    for (const key of ['descriptionUz', 'descriptionRu', 'deliveryTermsUz', 'deliveryTermsRu'] as const) {
      if (body[key] !== undefined) data[key] = json(body[key]);
    }
    return data as Prisma.ProductUncheckedUpdateInput & Prisma.ProductUncheckedCreateInput;
  }

  private async whereOf(filter: Omit<AdminProductFilter, 'sort' | 'status'>): Promise<Prisma.ProductWhereInput> {
    const where: Prisma.ProductWhereInput = {};
    if (filter.q) {
      // Sayt qidiruvi bilan bir xil kalit: lotin/kirill, apostroflar; har bir so'z topilishi kerak (tartibi muhim emas)
      const tokens = searchTokens(filter.q);
      where.OR = [
        ...(tokens.length ? [{ AND: tokens.map((token) => ({ searchText: { contains: escapeLike(token) } })) }] : []),
        { sku: filter.q.trim().toUpperCase() },
      ];
    }
    if (filter.categoryId) where.categoryId = { in: await this.categoryWithChildren(filter.categoryId) };
    if (filter.stock === 'in') where.stock = { gt: 0 };
    if (filter.stock === 'low') where.stock = { gt: 0, lte: LOW_STOCK_LABEL_AT };
    if (filter.stock === 'out') where.stock = 0;
    if (filter.onSale !== undefined) where.salePrice = filter.onSale ? { not: null } : null;
    return where;
  }

  private orderOf(sort: AdminProductListQuery['sort']): Prisma.ProductOrderByWithRelationInput[] {
    const order: Record<AdminProductListQuery['sort'], Prisma.ProductOrderByWithRelationInput> = {
      updated: { updatedAt: 'desc' },
      new: { createdAt: 'desc' },
      name: { nameUz: 'asc' },
      price_asc: { effectivePrice: 'asc' },
      price_desc: { effectivePrice: 'desc' },
      stock: { stock: 'asc' },
      views: { viewCount: 'desc' },
    };
    return [order[sort], { id: 'desc' }];
  }

  private async categoryWithChildren(categoryId: number): Promise<number[]> {
    const children = await this.prisma.category.findMany({ where: { parentId: categoryId }, select: { id: true } });
    return [categoryId, ...children.map((child) => child.id)];
  }

  private async assertCategory(client: Tx | PrismaService, categoryId: number) {
    const category = await client.category.findUnique({ where: { id: categoryId }, select: { id: true } });
    if (!category) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, 'Maʼlumotlar notoʻgʻri toʻldirilgan', [
        { field: 'categoryId', message: 'Kategoriya topilmadi' },
      ]);
    }
  }

  private async assertMedia(tx: Tx, ids: number[]) {
    const found = new Map((await tx.media.findMany({ where: { id: { in: ids } }, select: { id: true, mimeType: true } })).map((media) => [media.id, media.mimeType]));
    const fields = ids.flatMap((id, index) => {
      const mime = found.get(id);
      if (!mime) return [{ field: `images.${index}.mediaId`, message: 'Rasm topilmadi' }];
      return mime.startsWith('image/') ? [] : [{ field: `images.${index}.mediaId`, message: 'Bu rasm emas (video mahsulot rasmlariga qoʻyilmaydi)' }];
    });
    if (fields.length) throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, 'Maʼlumotlar notoʻgʻri toʻldirilgan', fields);
  }

  /** Keyingi bo'sh artikul: NF-1001, NF-1002… */
  private async nextSku(tx: Tx): Promise<string> {
    const [row] = await tx.$queryRaw<{ max: number | null }[]>`
      SELECT max(substring(sku FROM 4)::int) AS max FROM products WHERE sku ~ '^NF-[0-9]{1,9}$'`;
    return `NF-${Math.max(row?.max ?? 1000, 1000) + 1}`;
  }

  /** Nusxa uchun: NF-1001 → NF-1001-2, NF-1001-3…; nusxadan nusxa (NF-1001-2) ham NF-1001-3 */
  private async copySku(tx: Tx, sku: string): Promise<string> {
    const base = /^(.+-\d+)-\d+$/.exec(sku)?.[1] ?? sku;
    for (let n = 2; n < 1_000; n++) {
      const candidate = `${base.slice(0, 64 - String(n).length - 1)}-${n}`;
      if (!(await tx.product.findUnique({ where: { sku: candidate }, select: { id: true } }))) return candidate;
    }
    return this.nextSku(tx);
  }

  /**
   * Bo'sh havola. Band bo'lsa: aniq berilgan bo'lsa — 409, nomdan bo'lsa — «-2», «-3» qo'shiladi.
   * Boshqa mahsulotning eski havolasi ham band hisoblanadi — uning reklamasi buzilmasin.
   */
  private async allocateSlug(tx: Tx, source: string, productId: number | undefined, explicit: boolean): Promise<string> {
    const base = explicit ? source : slugify(source) || 'mahsulot';
    for (let n = 1; n < 1_000; n++) {
      const candidate = n === 1 ? base : `${base.slice(0, 200 - String(n).length - 1).replace(/-+$/, '')}-${n}`;
      // Tranzaksiya bitta ulanishda — so'rovlar ketma-ket
      const product = await tx.product.findFirst({ where: { slug: candidate, ...(productId ? { NOT: { id: productId } } : {}) }, select: { id: true } });
      const redirect = await tx.productSlugRedirect.findFirst({ where: { slug: candidate, ...(productId ? { NOT: { productId } } : {}) }, select: { slug: true } });
      if (!product && !redirect) return candidate;
      if (explicit) throw this.slugTaken();
    }
    throw this.slugTaken();
  }

  /** Eski havola saqlanadi (faqat saytda ko'ringan bo'lsa); o'zining eski havolasiga qaytsa — yozuv olib tashlanadi */
  private async moveSlug(tx: Tx, productId: number, oldSlug: string, newSlug: string, wasPublished: boolean) {
    await tx.productSlugRedirect.deleteMany({ where: { slug: newSlug, productId } });
    if (wasPublished) {
      await tx.productSlugRedirect.upsert({ where: { slug: oldSlug }, create: { slug: oldSlug, productId }, update: {} });
    }
  }

  private conflict(current: AdminProduct) {
    return new AppException(
      HttpStatus.CONFLICT,
      ProductErrorCode.VersionConflict,
      'Bu mahsulotni siz ochganingizdan keyin boshqa admin oʻzgartirdi. Sahifani yangilab, oʻzgarishlaringizni qayta kiriting',
      undefined,
      { currentVersion: current.version, updatedAt: current.updatedAt.toISOString() },
    );
  }

  private skuTaken() {
    return new AppException(HttpStatus.CONFLICT, ProductErrorCode.SkuTaken, 'Bu artikul band', [{ field: 'sku', message: 'Bu artikul boshqa mahsulotda bor' }]);
  }

  private slugTaken() {
    return new AppException(HttpStatus.CONFLICT, ProductErrorCode.SlugTaken, 'Bu havola band', [{ field: 'slug', message: 'Bu havola boshqa mahsulotda bor' }]);
  }
}
