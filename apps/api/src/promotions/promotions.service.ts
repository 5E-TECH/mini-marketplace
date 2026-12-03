import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { visibleCategoryWhere } from '../categories/category-visibility.js';
import { AppException, ErrorCode, type FieldError } from '../common/errors.js';
import { type Locale, localized } from '../common/locale.js';
import { escapeLike } from '../common/search.js';
import { fromTashkentTime, toTashkentInput } from '../common/time.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ProductStatus, PromotionStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { appliesTo, type DiscountRule, type EngineProduct, promotionBadge, salePriceFor, statusAt } from './discount.js';
import { PromotionEngine } from './promotion-engine.js';
import {
  type CreatePromotionBody,
  draftErrors,
  type PreviewPromotionBody,
  type PromotionDraft,
  type PromotionListQuery,
  type UpdatePromotionBody,
} from './promotion.schemas.js';

export const STATUS_LABELS: Record<PromotionStatus, string> = {
  SCHEDULED: 'Rejalashtirilgan',
  ACTIVE: 'Faol',
  ENDED: 'Tugagan',
  DISABLED: "O'chirilgan",
};

const include = {
  products: { select: { productId: true } },
  categories: { select: { categoryId: true } },
  _count: { select: { appliedProducts: true } },
} satisfies Prisma.PromotionInclude;
type PromotionRow = Prisma.PromotionGetPayload<{ include: typeof include }>;

const AUDITED = ['nameUz', 'nameRu', 'descriptionUz', 'descriptionRu', 'type', 'value', 'rounding', 'scope', 'startsAt', 'endsAt', 'showTimer', 'showOnHome', 'status', 'productIds', 'categoryIds'] as const;

const notFound = () => new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Aksiya topilmadi');
const invalid = (fields: FieldError[]) => new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", fields);

export interface ProductBrief {
  id: number;
  nameUz: string;
  sku: string;
  price: number;
  salePrice: number | null;
  costPrice: number | null;
}

export interface PromotionAnalysis {
  /** Qamrovdagi nashr etilgan mahsulotlar */
  scopeCount: number;
  /** Shulardan chegirma tushadiganlari («N ta mahsulotga qo'llanadi») */
  affectedCount: number;
  /** Yangi narx eskisidan kichik emas — ta'sir qilmaydi */
  notDiscountedCount: number;
  /** Saytda qanday ko'rinadi: birinchi 5 ta */
  sample: (ProductBrief & { discountPercent: number })[];
  belowCost: ProductBrief[];
  belowCostCount: number;
  /** Shu mahsulotlar boshqa faol yoki rejalashtirilgan aksiyada ham bor */
  overlaps: { id: number; name: string; status: PromotionStatus; badge: string; sharedCount: number }[];
}

/**
 * Admin uchun aksiyalar: CRUD, oldindan ko'rish va ogohlantirishlar; sayt uchun faol va «Tez orada» ro'yxati.
 * Har bir o'zgarishdan keyin dvigatel narxlarni darhol qayta hisoblaydi.
 */
@Injectable()
export class PromotionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly engine: PromotionEngine,
  ) {}

  // ───────────── Admin: o'qish ─────────────

  async list(query: PromotionListQuery) {
    const where: Prisma.PromotionWhereInput = query.q
      ? { OR: [{ nameUz: { contains: escapeLike(query.q), mode: 'insensitive' } }, { nameRu: { contains: escapeLike(query.q), mode: 'insensitive' } }] }
      : {};
    const [rows, byStatus] = await Promise.all([
      this.prisma.promotion.findMany({
        where: { ...where, ...(query.status ? { status: query.status } : {}) },
        include,
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.promotion.groupBy({ by: ['status'], where, _count: { _all: true }, orderBy: { status: 'asc' } }),
    ]);
    const counts = Object.fromEntries(byStatus.map((row) => [row.status, (row._count as { _all: number })._all]));

    // Faol va rejalashtirilganlar uchun tannarx ogohlantirishi (ro'yxat tepasidagi xabar)
    const items = [];
    for (const row of rows) {
      const view = this.view(row);
      if (row.status === PromotionStatus.ACTIVE || row.status === PromotionStatus.SCHEDULED) {
        const analysis = await this.analyze(this.draftOf(row), { rounding: row.rounding, excludeId: row.id });
        items.push({ ...view, belowCostCount: analysis.belowCostCount, belowCost: analysis.belowCost.slice(0, 5) });
      } else {
        items.push({ ...view, belowCostCount: 0, belowCost: [] });
      }
    }
    return {
      items,
      statusCounts: {
        all: Object.values(counts).reduce((sum, count) => sum + count, 0),
        SCHEDULED: counts.SCHEDULED ?? 0,
        ACTIVE: counts.ACTIVE ?? 0,
        ENDED: counts.ENDED ?? 0,
        DISABLED: counts.DISABLED ?? 0,
      },
    };
  }

  async get(id: number) {
    const row = await this.prisma.promotion.findUnique({ where: { id }, include });
    if (!row) throw notFound();
    const analysis = await this.analyze(this.draftOf(row), { rounding: row.rounding, excludeId: row.id });
    return { ...this.view(row), analysis };
  }

  /** «Natija» bloki: nechta mahsulotga, saytda qanday, tannarx va to'qnashuv — saqlamasdan */
  async preview(body: PreviewPromotionBody) {
    await this.assertReferences(body);
    return this.analyze(body, { rounding: body.rounding, excludeId: body.excludePromotionId });
  }

  // ───────────── Admin: yozish ─────────────

  async create(body: CreatePromotionBody) {
    await this.assertReferences(body);
    const startsAt = fromTashkentTime(body.startsAt);
    const endsAt = fromTashkentTime(body.endsAt);
    const now = new Date();
    if (endsAt <= now) throw invalid([{ field: 'endsAt', message: "Tugash vaqti o'tib ketgan" }]);
    const analysis = await this.analyze(body, { rounding: body.rounding });
    this.assertAmountBelowPrices(body, analysis);

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.promotion.create({
        data: {
          nameUz: body.nameUz,
          nameRu: body.nameRu ?? null,
          descriptionUz: body.descriptionUz ?? null,
          descriptionRu: body.descriptionRu ?? null,
          type: body.type,
          value: body.value,
          rounding: body.rounding,
          scope: body.scope,
          status: statusAt(startsAt, endsAt, now),
          startsAt,
          endsAt,
          showTimer: body.showTimer ?? true,
          showOnHome: body.showOnHome ?? true,
          products: body.scope === 'PRODUCTS' ? { create: [...new Set(body.productIds)].map((productId) => ({ productId })) } : undefined,
          categories: body.scope === 'CATEGORIES' ? { create: [...new Set(body.categoryIds)].map((categoryId) => ({ categoryId })) } : undefined,
        },
        include,
      });
      await this.audit.recordChange(
        { action: 'promotion.create', section: 'promotion', entityId: row.id, entityLabel: row.nameUz, before: {}, after: this.snapshot(row), only: AUDITED },
        tx,
      );
      return row;
    });
    await this.engine.recalculate();
    return this.respond(created.id, analysis);
  }

  async update(id: number, body: UpdatePromotionBody) {
    const before = await this.prisma.promotion.findUnique({ where: { id }, include });
    if (!before) throw notFound();

    const merged: PromotionDraft & DiscountRule = {
      type: body.type ?? before.type,
      value: body.value ?? before.value,
      rounding: body.rounding ?? before.rounding,
      scope: body.scope ?? before.scope,
      productIds: body.productIds ?? before.products.map((link) => link.productId),
      categoryIds: body.categoryIds ?? before.categories.map((link) => link.categoryId),
      startsAt: body.startsAt ?? toTashkentInput(before.startsAt),
      endsAt: body.endsAt ?? toTashkentInput(before.endsAt),
    };
    const errors = draftErrors(merged);
    if (errors.length) throw invalid(errors);
    await this.assertReferences(merged);
    const analysis = await this.analyze(merged, { rounding: merged.rounding, excludeId: id });
    this.assertAmountBelowPrices(merged, analysis);

    const startsAt = fromTashkentTime(merged.startsAt!);
    const endsAt = fromTashkentTime(merged.endsAt!);
    const status = before.status === PromotionStatus.DISABLED ? PromotionStatus.DISABLED : statusAt(startsAt, endsAt, new Date());

    await this.prisma.$transaction(async (tx) => {
      if (body.scope !== undefined || body.productIds !== undefined) {
        await tx.promotionProduct.deleteMany({ where: { promotionId: id } });
        if (merged.scope === 'PRODUCTS') {
          await tx.promotionProduct.createMany({ data: [...new Set(merged.productIds)].map((productId) => ({ promotionId: id, productId })) });
        }
      }
      if (body.scope !== undefined || body.categoryIds !== undefined) {
        await tx.promotionCategory.deleteMany({ where: { promotionId: id } });
        if (merged.scope === 'CATEGORIES') {
          await tx.promotionCategory.createMany({ data: [...new Set(merged.categoryIds)].map((categoryId) => ({ promotionId: id, categoryId })) });
        }
      }
      const after = await tx.promotion.update({
        where: { id },
        data: {
          ...(body.nameUz !== undefined ? { nameUz: body.nameUz } : {}),
          ...(body.nameRu !== undefined ? { nameRu: body.nameRu } : {}),
          ...(body.descriptionUz !== undefined ? { descriptionUz: body.descriptionUz } : {}),
          ...(body.descriptionRu !== undefined ? { descriptionRu: body.descriptionRu } : {}),
          ...(body.showTimer !== undefined ? { showTimer: body.showTimer } : {}),
          ...(body.showOnHome !== undefined ? { showOnHome: body.showOnHome } : {}),
          type: merged.type,
          value: merged.value,
          rounding: merged.rounding,
          scope: merged.scope,
          startsAt,
          endsAt,
          status,
        },
        include,
      });
      await this.audit.recordChange(
        { action: 'promotion.update', section: 'promotion', entityId: id, entityLabel: after.nameUz, before: this.snapshot(before), after: this.snapshot(after), only: AUDITED },
        tx,
      );
    });
    // Faol aksiyani tahrirlash saytda darhol ko'rinadi
    await this.engine.recalculate();
    return this.respond(id, analysis);
  }

  /** «Saytda» tugmasi: o'chirilsa muddatidan qat'i nazar to'xtaydi va narxlar darhol qaytadi */
  async setEnabled(id: number, enabled: boolean) {
    const before = await this.prisma.promotion.findUnique({ where: { id }, include });
    if (!before) throw notFound();
    const status = enabled ? statusAt(before.startsAt, before.endsAt, new Date()) : PromotionStatus.DISABLED;
    if (status !== before.status) {
      await this.prisma.$transaction(async (tx) => {
        await tx.promotion.update({ where: { id }, data: { status, disabledAt: enabled ? null : new Date() } });
        await this.audit.record(
          {
            action: enabled ? 'promotion.enable' : 'promotion.disable',
            section: 'promotion',
            entityId: id,
            entityLabel: before.nameUz,
            changes: { status: { old: before.status, new: status } },
          },
          tx,
        );
      });
      await this.engine.recalculate();
    }
    return this.respond(id);
  }

  async remove(id: number) {
    const before = await this.prisma.promotion.findUnique({ where: { id }, select: { id: true, nameUz: true, status: true } });
    if (!before) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      await tx.promotion.delete({ where: { id } });
      await this.audit.record({ action: 'promotion.delete', section: 'promotion', entityId: id, entityLabel: before.nameUz, changes: { status: before.status } }, tx);
    });
    await this.engine.recalculate();
  }

  // ───────────── Sayt ─────────────

  /** Aksiyalar sahifasi: faol aksiyalar (mahsulotlar soni bilan) va «Tez orada» */
  async publicList(locale: Locale) {
    const visibleOnSale: Prisma.ProductWhereInput = { status: ProductStatus.PUBLISHED, category: visibleCategoryWhere };
    const [active, upcoming, counts] = await Promise.all([
      this.prisma.promotion.findMany({ where: { status: PromotionStatus.ACTIVE }, orderBy: [{ endsAt: 'asc' }, { id: 'asc' }] }),
      this.prisma.promotion.findMany({ where: { status: PromotionStatus.SCHEDULED }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 10 }),
      this.prisma.product.groupBy({
        by: ['activePromotionId'],
        where: { ...visibleOnSale, activePromotionId: { not: null } },
        _count: { _all: true },
        orderBy: { activePromotionId: 'asc' },
      }),
    ]);
    const perPromotion = new Map(counts.map((row) => [row.activePromotionId, (row._count as { _all: number })._all]));
    const card = (promotion: (typeof active)[number]) => ({
      id: promotion.id,
      name: localized(promotion.nameUz, promotion.nameRu, locale),
      description: localized(promotion.descriptionUz, promotion.descriptionRu, locale),
      badge: promotionBadge(promotion, locale),
      type: promotion.type,
      value: promotion.value,
      startsAt: promotion.startsAt,
      endsAt: promotion.endsAt,
      showTimer: promotion.showTimer,
      showOnHome: promotion.showOnHome,
    });
    const activeCards = active.map((promotion) => ({ ...card(promotion), productCount: perPromotion.get(promotion.id) ?? 0 })).filter((item) => item.productCount > 0);
    return {
      active: activeCards,
      upcoming: upcoming.map(card),
      totals: { active: activeCards.length, products: activeCards.reduce((sum, item) => sum + item.productCount, 0) },
    };
  }

  // ───────────── Ichki ─────────────

  private async respond(id: number, analysis?: PromotionAnalysis) {
    const row = await this.prisma.promotion.findUniqueOrThrow({ where: { id }, include });
    const result = analysis ?? (await this.analyze(this.draftOf(row), { rounding: row.rounding, excludeId: id }));
    return { ...this.view(row), analysis: result, warnings: this.warnings(result) };
  }

  private warnings(analysis: PromotionAnalysis) {
    const warnings: { code: string; message: string; [key: string]: unknown }[] = [];
    if (analysis.belowCostCount) {
      warnings.push({
        code: 'SALE_BELOW_COST',
        message: `${analysis.belowCostCount} ta mahsulotda chegirmali narx tannarxdan past bo'ladi`,
        products: analysis.belowCost,
      });
    }
    for (const overlap of analysis.overlaps) {
      warnings.push({
        code: 'OVERLAP',
        message: `${overlap.sharedCount} ta mahsulot «${overlap.name}» aksiyasida ham bor — eng katta chegirma qo'llanadi`,
        promotion: overlap,
      });
    }
    if (analysis.notDiscountedCount) {
      warnings.push({ code: 'NOT_DISCOUNTED', message: `${analysis.notDiscountedCount} ta mahsulotda yangi narx eski narxdan kichik emas — ularga ta'sir qilmaydi` });
    }
    return warnings;
  }

  private view(row: PromotionRow) {
    return {
      id: row.id,
      nameUz: row.nameUz,
      nameRu: row.nameRu,
      descriptionUz: row.descriptionUz,
      descriptionRu: row.descriptionRu,
      type: row.type,
      value: row.value,
      rounding: row.rounding,
      badge: promotionBadge(row),
      scope: row.scope,
      productIds: row.products.map((link) => link.productId),
      categoryIds: row.categories.map((link) => link.categoryId),
      status: row.status,
      statusLabel: STATUS_LABELS[row.status],
      /** Saytda ko'rsatiladimi («Saytda» tugmasi) */
      enabled: row.status !== PromotionStatus.DISABLED,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      /** Admin formasi uchun Toshkent vaqti */
      startsAtLocal: toTashkentInput(row.startsAt),
      endsAtLocal: toTashkentInput(row.endsAt),
      showTimer: row.showTimer,
      showOnHome: row.showOnHome,
      disabledAt: row.disabledAt,
      /** Hozir shu aksiya narxi qo'yilgan mahsulotlar (to'qnashuvda yutganlari) */
      appliedCount: row._count.appliedProducts,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private snapshot(row: PromotionRow) {
    return {
      ...row,
      productIds: row.products.map((link) => link.productId).sort((a, b) => a - b),
      categoryIds: row.categories.map((link) => link.categoryId).sort((a, b) => a - b),
    };
  }

  private draftOf(row: PromotionRow): PromotionDraft {
    return {
      type: row.type,
      value: row.value,
      scope: row.scope,
      productIds: row.products.map((link) => link.productId),
      categoryIds: row.categories.map((link) => link.categoryId),
      startsAt: toTashkentInput(row.startsAt),
      endsAt: toTashkentInput(row.endsAt),
    };
  }

  /** Qamrovdagi mahsulotlarga shu aksiyani alohida qo'llab ko'radi */
  private async analyze(draft: PromotionDraft, options: { rounding: number; excludeId?: number }): Promise<PromotionAnalysis> {
    const rule: DiscountRule = { type: draft.type, value: draft.value, rounding: options.rounding };
    const scope = { scope: draft.scope, productIds: new Set(draft.productIds ?? []), categoryIds: new Set(draft.categoryIds ?? []) };

    const products = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.PUBLISHED,
        ...(draft.scope === 'PRODUCTS' ? { id: { in: [...scope.productIds] } } : {}),
        ...(draft.scope === 'CATEGORIES'
          ? { OR: [{ categoryId: { in: [...scope.categoryIds] } }, { category: { parentId: { in: [...scope.categoryIds] } } }] }
          : {}),
      },
      select: { id: true, nameUz: true, sku: true, price: true, costPrice: true, categoryId: true, category: { select: { parentId: true } } },
      orderBy: { id: 'asc' },
    });

    const sample: PromotionAnalysis['sample'] = [];
    const belowCost: ProductBrief[] = [];
    let affected = 0;
    for (const product of products) {
      const salePrice = salePriceFor(product.price, rule);
      if (salePrice === null) continue;
      affected++;
      const brief = { id: product.id, nameUz: product.nameUz, sku: product.sku, price: product.price, salePrice, costPrice: product.costPrice };
      if (sample.length < 5) sample.push({ ...brief, discountPercent: Math.round((1 - salePrice / product.price) * 100) });
      if (product.costPrice !== null && salePrice < product.costPrice) belowCost.push(brief);
    }

    // To'qnashuv: boshqa faol/rejalashtirilgan aksiyalar, muddati kesishgan, umumiy mahsulotlari bor
    const startsAt = draft.startsAt ? fromTashkentTime(draft.startsAt) : undefined;
    const endsAt = draft.endsAt ? fromTashkentTime(draft.endsAt) : undefined;
    const others = await this.prisma.promotion.findMany({
      where: {
        status: { in: [PromotionStatus.ACTIVE, PromotionStatus.SCHEDULED] },
        ...(options.excludeId ? { id: { not: options.excludeId } } : {}),
        ...(startsAt && endsAt ? { startsAt: { lt: endsAt }, endsAt: { gt: startsAt } } : {}),
      },
      include: { products: { select: { productId: true } }, categories: { select: { categoryId: true } } },
    });
    const overlaps = others
      .map((other) => {
        const otherScope = { scope: other.scope, productIds: new Set(other.products.map((link) => link.productId)), categoryIds: new Set(other.categories.map((link) => link.categoryId)) };
        const sharedCount = products.filter((product) => {
          const target: EngineProduct = { id: product.id, price: product.price, categoryId: product.categoryId, parentCategoryId: product.category?.parentId ?? null };
          return appliesTo(otherScope, target);
        }).length;
        return { id: other.id, name: other.nameUz, status: other.status, badge: promotionBadge(other), sharedCount };
      })
      .filter((overlap) => overlap.sharedCount > 0);

    return {
      scopeCount: products.length,
      affectedCount: affected,
      notDiscountedCount: products.length - affected,
      sample,
      belowCost: belowCost.slice(0, 20),
      belowCostCount: belowCost.length,
      overlaps,
    };
  }

  /** C: narxdan katta (yoki teng) summa → rad, qaysi mahsulotlar ekani bilan */
  private assertAmountBelowPrices(draft: PromotionDraft, analysis: PromotionAnalysis) {
    if (draft.type !== 'AMOUNT' || analysis.notDiscountedCount === 0) return;
    throw invalid([
      {
        field: 'value',
        message: `Chegirma summasi ${analysis.notDiscountedCount} ta mahsulot narxidan katta yoki teng — summani kamaytiring yoki qamrovni toraytiring`,
      },
    ]);
  }

  private async assertReferences(draft: PromotionDraft) {
    const fields: FieldError[] = [];
    if (draft.scope === 'PRODUCTS' && draft.productIds?.length) {
      const ids = [...new Set(draft.productIds)];
      const found = await this.prisma.product.count({ where: { id: { in: ids } } });
      if (found !== ids.length) fields.push({ field: 'productIds', message: `${ids.length - found} ta mahsulot topilmadi` });
    }
    if (draft.scope === 'CATEGORIES' && draft.categoryIds?.length) {
      const ids = [...new Set(draft.categoryIds)];
      const found = await this.prisma.category.count({ where: { id: { in: ids } } });
      if (found !== ids.length) fields.push({ field: 'categoryIds', message: `${ids.length - found} ta kategoriya topilmadi` });
    }
    if (fields.length) throw invalid(fields);
  }
}
