import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PromotionStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { bestSale, type EnginePromotion, type EngineProduct } from './discount.js';

/** Bir vaqtda faqat bitta qayta hisoblash (bir nechta server yoki parallel so'rov bo'lsa ham) */
const RECALC_LOCK = 8_270_101;

export interface RecalcResult {
  checked: number;
  changed: number;
  ms: number;
}

/**
 * Aksiyalar dvigateli — mahsulotlardagi chegirmali narxning yagona manbasi.
 * - `recalculate`: har bir mahsulotga faol aksiyalardan eng kattasini qo'yadi (yoki olib tashlaydi);
 * - `tick`: vaqti kelgan aksiyalarni yoqadi va tugaganlarini o'chiradi («Tizim» nomidan jurnalga).
 * Katalog, detail, savat, buyurtma, OG va feed shu natijani (`products.sale_price`) o'qiydi.
 */
@Injectable()
export class PromotionEngine {
  private readonly logger = new Logger('Aksiyalar');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async recalculate(productIds?: readonly number[]): Promise<RecalcResult> {
    const started = performance.now();
    const result = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(${RECALC_LOCK}::bigint)`;

        const promotions: EnginePromotion[] = (
          await tx.promotion.findMany({
            where: { status: PromotionStatus.ACTIVE },
            select: {
              id: true,
              type: true,
              value: true,
              rounding: true,
              scope: true,
              endsAt: true,
              products: { select: { productId: true } },
              categories: { select: { categoryId: true } },
            },
          })
        ).map((promotion) => ({
          ...promotion,
          productIds: new Set(promotion.products.map((link) => link.productId)),
          categoryIds: new Set(promotion.categories.map((link) => link.categoryId)),
        }));

        const products = await tx.product.findMany({
          where: productIds ? { id: { in: [...productIds] } } : undefined,
          select: {
            id: true,
            price: true,
            categoryId: true,
            salePrice: true,
            activePromotionId: true,
            saleEndsAt: true,
            category: { select: { parentId: true } },
          },
        });

        const changes: { id: number; price: number; salePrice: number | null; promotionId: number | null; endsAt: Date | null }[] = [];
        for (const product of products) {
          const target: EngineProduct = { id: product.id, price: product.price, categoryId: product.categoryId, parentCategoryId: product.category?.parentId ?? null };
          const best = bestSale(target, promotions);
          const next = {
            salePrice: best?.salePrice ?? null,
            promotionId: best?.promotion.id ?? null,
            endsAt: best?.promotion.endsAt ?? null,
          };
          if (
            next.salePrice !== product.salePrice ||
            next.promotionId !== product.activePromotionId ||
            next.endsAt?.getTime() !== product.saleEndsAt?.getTime()
          ) {
            changes.push({ id: product.id, price: product.price, ...next });
          }
        }

        // Bitta so'rov bilan; narx orada o'zgargan mahsulotga tegilmaydi (keyingi hisobda to'g'rilanadi)
        for (let start = 0; start < changes.length; start += 1_000) {
          const chunk = changes.slice(start, start + 1_000);
          await tx.$executeRaw`
            UPDATE products AS p
            SET sale_price = v.sale_price, active_promotion_id = v.promotion_id, sale_ends_at = v.ends_at, updated_at = now()
            FROM unnest(
              ${chunk.map((change) => change.id)}::int[],
              ${chunk.map((change) => change.price)}::int[],
              ${chunk.map((change) => change.salePrice)}::int[],
              ${chunk.map((change) => change.promotionId)}::int[],
              ${chunk.map((change) => change.endsAt)}::timestamptz[]
            ) AS v(id, price, sale_price, promotion_id, ends_at)
            WHERE p.id = v.id AND p.price = v.price`;
        }
        return { checked: products.length, changed: changes.length };
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
    const ms = Math.round(performance.now() - started);
    if (result.changed) this.logger.log(`Narxlar qayta hisoblandi: ${result.changed} ta mahsulot o'zgardi (${result.checked} tekshirildi, ${ms} ms)`);
    return { ...result, ms };
  }

  /**
   * Vaqti kelganini yoqadi, tugaganini yopadi. Har bir o'tish jurnalga «Tizim» nomidan yoziladi.
   * Ikki server bir vaqtda chaqirsa ham har bir o'tish bir marta bo'ladi (shartli yangilash).
   */
  async tick(now = new Date()): Promise<{ activated: number; ended: number }> {
    const due = await this.prisma.promotion.findMany({
      where: {
        OR: [
          { status: PromotionStatus.SCHEDULED, startsAt: { lte: now } },
          { status: { in: [PromotionStatus.SCHEDULED, PromotionStatus.ACTIVE] }, endsAt: { lte: now } },
        ],
      },
      select: { id: true, nameUz: true, status: true, endsAt: true },
    });

    let activated = 0;
    let ended = 0;
    for (const promotion of due) {
      const next = promotion.endsAt <= now ? PromotionStatus.ENDED : PromotionStatus.ACTIVE;
      const { count } = await this.prisma.promotion.updateMany({ where: { id: promotion.id, status: promotion.status }, data: { status: next } });
      if (!count) continue;
      if (next === PromotionStatus.ACTIVE) activated++;
      else ended++;
      await this.audit.record({
        action: next === PromotionStatus.ACTIVE ? 'promotion.activate' : 'promotion.end',
        section: 'promotion',
        entityId: promotion.id,
        entityLabel: promotion.nameUz,
        changes: { status: { old: promotion.status, new: next } },
      });
    }

    if (activated || ended) {
      this.logger.log(`Aksiyalar: ${activated} ta yoqildi, ${ended} ta tugadi`);
      await this.recalculate();
    }
    return { activated, ended };
  }
}
