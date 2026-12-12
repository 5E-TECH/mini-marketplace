import { InjectQueue } from '@nestjs/bullmq';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { actionLabel, summarizeChanges } from '../audit/audit.labels.js';
import type { ClientInfo } from '../auth/auth.types.js';
import { AuthThrottleService } from '../auth/auth-throttle.service.js';
import { AppException, ErrorCode } from '../common/errors.js';
import type { Locale } from '../common/locale.js';
import { escapeLike } from '../common/search.js';
import { formatTashkent, fromTashkentTime } from '../common/time.js';
import { inBatches, streamXlsx } from '../common/xlsx.js';
import { Prisma } from '../generated/prisma/client.js';
import { AuditActorType, OrderStatus, ProductStatus } from '../generated/prisma/enums.js';
import { MetaEventsService, type PurchaseVisitor } from '../meta/meta-events.service.js';
import { LowStockService } from '../notifications/low-stock.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateOrderBody, OrderFilter, OrderListQuery, QuoteBody, UpdateOrderBody } from './order.schemas.js';
import { type CartPricing, type DeliverySettings, priceCart, type PricingProduct } from './order-pricing.js';
import { allowedTransitions, canTransition, ORDER_STATUS_LABELS, STOCK_DEDUCTED_STATUSES } from './order-status.js';
import { ORDER_SOURCE_LABELS, utmLabel } from './order-telegram.js';
import { notifyNewOrderJob, ORDERS_QUEUE } from './orders.constants.js';

type Tx = Prisma.TransactionClient;

export { ORDERS_QUEUE, OrderJob } from './orders.constants.js';

export const OrderErrorCode = {
  CartProblems: 'CART_PROBLEMS',
  InvalidTransition: 'INVALID_TRANSITION',
  InsufficientStock: 'INSUFFICIENT_STOCK',
  VersionConflict: 'VERSION_CONFLICT',
  DuplicateOrder: 'DUPLICATE_ORDER',
  PriceChanged: 'PRICE_CHANGED',
} as const;

/** Shu oraliqda bir telefondan ikkinchi buyurtma — ogohlantirish (BE-10 TC5) */
export const DUPLICATE_WINDOW_MS = 60_000;

/** Bitta IP'dan daqiqada ko'pi bilan shuncha buyurtma */
export const ORDER_IP_LIMIT = { limit: 5, windowSeconds: 60 };
const EXPORT_LIMIT = 20_000;
const DAY_MS = 86_400_000;
const CUSTOMER_ACTOR = { type: AuditActorType.GUEST, name: 'Mijoz' };

const notFound = () => new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Buyurtma topilmadi');

const DEFAULT_DELIVERY: DeliverySettings = { tashkentCity: null, tashkentRegion: null, otherRegions: null, freeFrom: null };

const itemsInclude = { items: { orderBy: { id: 'asc' } } } satisfies Prisma.OrderInclude;
type OrderWithItems = Prisma.OrderGetPayload<{ include: typeof itemsInclude }>;
const productIdsOf = (order: OrderWithItems) => order.items.flatMap((item) => (item.productId === null ? [] : [item.productId]));

/**
 * Buyurtmalar. Narx faqat serverda hisoblanadi; qoldiq tasdiqlanganda ayriladi va bekor qilinsa qaytadi;
 * Telegram xabari navbat orqali (Telegram ishlamasa ham buyurtma saqlanadi).
 */
@Injectable()
export class OrdersService {
  private readonly logger = new Logger('Buyurtmalar');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly throttle: AuthThrottleService,
    @InjectQueue(ORDERS_QUEUE) private readonly queue: Queue,
    private readonly lowStock: LowStockService,
    private readonly meta: MetaEventsService,
  ) {}

  // ───────────── Sayt ─────────────

  /** Savat: joriy narxlar, chegirma, yetkazish, mavjudlik muammolari va «narx o'zgardi» — buyurtma bermasdan */
  async quote(body: QuoteBody) {
    const pricing = await this.price(this.prisma, body.items, body.deliveryMethod ?? null, body.deliveryZone, body.lang);
    return this.pricingView(pricing);
  }

  /** Savat, «Bir klikda» va buyurtma sahifasi — bitta endpoint */
  async create(body: CreateOrderBody, idempotencyKey: string | undefined, client: ClientInfo, visitor: PurchaseVisitor = {}) {
    const key = idempotencyKey ?? body.idempotencyKey;
    if (key) {
      const existing = await this.prisma.order.findUnique({ where: { idempotencyKey: key }, select: { id: true } });
      if (existing) return { replayed: true, order: await this.receipt(existing.id) };
    }

    const wait = await this.throttle.hit('order-ip', client.ip ?? 'unknown', ORDER_IP_LIMIT.limit, ORDER_IP_LIMIT.windowSeconds);
    if (wait) {
      throw new AppException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TooManyRequests, "Buyurtmalar juda ko'p. Birozdan keyin qayta urinib ko'ring", undefined, {
        retryAfterSeconds: wait,
      });
    }

    // Bir telefondan 1 daqiqa ichida ikkinchi buyurtma: ogohlantirish, mijoz tasdiqlasa — yaratiladi
    if (!body.confirmDuplicate) {
      const recent = await this.prisma.order.findFirst({
        where: { customerPhone: body.phone, status: { not: OrderStatus.CANCELLED }, createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      if (recent) {
        throw new AppException(
          HttpStatus.CONFLICT,
          OrderErrorCode.DuplicateOrder,
          'Bu raqamdan hozirgina buyurtma qabul qilingan. Yana bittasini berasizmi?',
          undefined,
          { secondsAgo: Math.max(1, Math.round((Date.now() - recent.createdAt.getTime()) / 1_000)) },
        );
      }
    }

    let created: { id: number; metaEventId: string; pricing: CartPricing };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const pricing = await this.price(tx, body.items, body.deliveryMethod ?? null, body.deliveryZone, body.lang);
        if (pricing.problems.length) {
          throw new AppException(
            HttpStatus.CONFLICT,
            OrderErrorCode.CartProblems,
            "Savatdagi ba'zi mahsulotlar o'zgardi — tekshirib, qayta yuboring",
            undefined,
            { problems: pricing.problems },
          );
        }
        // Buyurtma sahifasi: sahifa ochiq turganda narx o'zgargan bo'lsa — avval yangi narxni ko'rsatish
        if (body.onPriceChange === 'ask' && pricing.priceChanges.length) {
          throw new AppException(HttpStatus.CONFLICT, OrderErrorCode.PriceChanged, "Narx o'zgardi — yangi narxni tasdiqlang", undefined, {
            priceChanges: pricing.priceChanges,
            subtotal: pricing.subtotal,
            deliveryFee: pricing.deliveryFee,
            total: pricing.total,
          });
        }
        const order = await tx.order.create({
          data: {
            source: body.source,
            locale: body.lang,
            customerName: body.customerName,
            customerPhone: body.phone,
            deliveryMethod: body.deliveryMethod ?? null,
            address: body.address ?? null,
            comment: body.comment ?? null,
            subtotal: pricing.subtotal,
            deliveryFee: pricing.deliveryFee,
            total: pricing.total,
            utmSource: body.utm?.source ?? null,
            utmMedium: body.utm?.medium ?? null,
            utmCampaign: body.utm?.campaign ?? null,
            utmContent: body.utm?.content ?? null,
            utmTerm: body.utm?.term ?? null,
            fbclid: body.fbclid ?? null,
            landingPath: body.landingPath ?? null,
            referrer: body.referrer ?? null,
            idempotencyKey: key ?? null,
            clientIp: client.ip,
            userAgent: client.userAgent,
            items: {
              create: pricing.lines.map((line) => ({
                productId: line.productId,
                promotionId: line.promotionId,
                sku: line.sku,
                productName: line.nameUz,
                basePrice: line.basePrice,
                unitPrice: line.unitPrice,
                quantity: line.quantity,
                lineTotal: line.lineTotal,
              })),
            },
          },
        });
        // «Ommabop» saralash uchun
        await tx.product.updateMany({ where: { id: { in: pricing.lines.map((line) => line.productId) } }, data: { orderCount: { increment: 1 } } });
        await this.audit.record(
          {
            action: 'order.create',
            section: 'order',
            entityId: order.id,
            entityLabel: `#${order.id}`,
            changes: { total: order.total, source: ORDER_SOURCE_LABELS[order.source], items: pricing.lines.length },
            actor: CUSTOMER_ACTOR,
          },
          tx,
        );
        return { id: order.id, metaEventId: order.metaEventId, pricing };
      });
    } catch (error) {
      // Bir xil kalit bilan parallel yuborish: ikkinchisi birinchisini qaytaradi
      if (key && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.prisma.order.findUnique({ where: { idempotencyKey: key }, select: { id: true } });
        if (existing) return { replayed: true, order: await this.receipt(existing.id) };
      }
      throw error;
    }

    const job = notifyNewOrderJob(created.id);
    await this.queue
      .add(job.name, job.data, job.opts)
      .catch((error: Error) => this.logger.error(`#${created.id} Telegram navbatiga qo'yilmadi: ${error.message}`));
    // Meta Conversions API — Purchase (Pixel bilan bir xil event_id). Navbat ishlamasa ham buyurtma qabul qilingan
    await this.meta
      .purchase(created, visitor)
      .catch((error: Error) => this.logger.error(`#${created.id} Meta Purchase navbatiga qo'yilmadi: ${error.message}`));

    return { replayed: false, order: await this.receipt(created.id, created.pricing.priceChanges) };
  }

  /**
   * Rahmat sahifasi: faqat buyurtma tokeni bilan (raqam bilan begona buyurtmani ko'rib bo'lmaydi).
   * Birinchi ochilishda `purchase.alreadySent = false` — Meta Purchase shunda yuboriladi; keyingilarida `true`.
   * Shaxsiy ma'lumot (ism, telefon, manzil) qaytmaydi.
   */
  async thankYou(token: string) {
    const order = await this.prisma.order.findUnique({ where: { publicToken: token }, include: itemsInclude });
    if (!order) throw notFound();
    const { count } = await this.prisma.order.updateMany({ where: { id: order.id, thankYouViewedAt: null }, data: { thankYouViewedAt: new Date() } });
    return {
      number: order.id,
      status: order.status,
      source: order.source,
      createdAt: order.createdAt,
      items: order.items.map((item) => ({ productId: item.productId, name: item.productName, quantity: item.quantity, unitPrice: item.unitPrice, lineTotal: item.lineTotal })),
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
      purchase: {
        /** true — Purchase avval yuborilgan, sahifa yangilansa qayta yuborilmaydi */
        alreadySent: count === 0,
        eventId: order.metaEventId,
        value: order.total,
        currency: 'UZS',
        contentIds: order.items.flatMap((item) => (item.productId ? [String(item.productId)] : [])),
        numItems: order.items.reduce((sum, item) => sum + item.quantity, 0),
      },
    };
  }

  // ───────────── Admin ─────────────

  async list(query: OrderListQuery) {
    const { page, pageSize, status, ...filter } = query;
    const base = this.whereOf(filter);
    const where: Prisma.OrderWhereInput = { ...base, ...(status ? { status } : {}) };
    const [items, totals, revenue, byStatus] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { _count: { select: { items: true } } },
      }),
      this.prisma.order.aggregate({ where, _count: { _all: true }, _sum: { total: true } }),
      // Tushum — bekor qilinmaganlar (dashboard bilan bir xil qoida)
      this.prisma.order.aggregate({ where: { AND: [where, { status: { not: OrderStatus.CANCELLED } }] }, _sum: { total: true } }),
      this.prisma.order.groupBy({ by: ['status'], where: base, _count: { _all: true }, orderBy: { status: 'asc' } }),
    ]);
    const counts = Object.fromEntries(byStatus.map((row) => [row.status, (row._count as { _all: number })._all]));
    return {
      items: items.map((order) => ({
        id: order.id,
        number: order.id,
        createdAt: order.createdAt,
        status: order.status,
        statusLabel: ORDER_STATUS_LABELS[order.status],
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        total: order.total,
        source: order.source,
        sourceLabel: ORDER_SOURCE_LABELS[order.source],
        utm: utmLabel(order),
        itemsCount: order._count.items,
        version: order.version,
      })),
      page,
      pageSize,
      /** Filtrga mos jami — Excel bilan bir xil */
      total: totals._count._all,
      totalSum: totals._sum.total ?? 0,
      /** Tushum: bekor qilinganlarsiz — dashboard bilan bir xil */
      revenue: revenue._sum.total ?? 0,
      statusCounts: {
        all: Object.values(counts).reduce((sum, count) => sum + count, 0),
        NEW: counts.NEW ?? 0,
        CONFIRMED: counts.CONFIRMED ?? 0,
        SHIPPED: counts.SHIPPED ?? 0,
        DELIVERED: counts.DELIVERED ?? 0,
        CANCELLED: counts.CANCELLED ?? 0,
      },
    };
  }

  async get(id: number) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: { orderBy: { id: 'asc' }, include: { product: { select: { slug: true } } } } },
    });
    if (!order) throw notFound();
    // Shu raqamdan boshqa buyurtmalar — takroriy bo'lishi mumkin (BE-10 TC5)
    const samePhoneOrders = await this.prisma.order.findMany({
      where: { customerPhone: order.customerPhone, id: { not: id } },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, createdAt: true, status: true, total: true, source: true },
    });
    const history = await this.prisma.auditLog.findMany({
      where: { entityType: 'order', entityId: String(id) },
      orderBy: { id: 'asc' },
      select: { createdAt: true, actorName: true, action: true, changes: true },
    });
    const { items, idempotencyKey: _key, publicToken: _token, ...fields } = order;
    return {
      ...fields,
      number: order.id,
      statusLabel: ORDER_STATUS_LABELS[order.status],
      sourceLabel: ORDER_SOURCE_LABELS[order.source],
      utm: utmLabel(order),
      itemsTotal: items.reduce((sum, item) => sum + item.basePrice * item.quantity, 0),
      discount: items.reduce((sum, item) => sum + (item.basePrice - item.unitPrice) * item.quantity, 0),
      items: items.map(({ product, ...item }) => ({
        ...item,
        /** O'chirilgan mahsulot — null; nomi, artikuli va narxi baribir ko'rinadi */
        productSlug: product?.slug ?? null,
      })),
      allowedTransitions: allowedTransitions(order.status).map((status) => ({ status, label: ORDER_STATUS_LABELS[status] })),
      samePhoneOrders: samePhoneOrders.map((other) => ({
        number: other.id,
        createdAt: other.createdAt,
        status: other.status,
        statusLabel: ORDER_STATUS_LABELS[other.status],
        total: other.total,
        sourceLabel: ORDER_SOURCE_LABELS[other.source],
        /** 10 daqiqa ichida — ehtimol takroriy */
        possibleDuplicate: Math.abs(other.createdAt.getTime() - order.createdAt.getTime()) <= 10 * 60_000,
      })),
      history: history.map((entry) => ({
        at: entry.createdAt,
        actor: entry.actorName,
        action: actionLabel(entry.action),
        summary: summarizeChanges(entry.changes),
      })),
    };
  }

  /** Holat, izoh, yetkazish. Holat faqat ruxsat etilgan tartibda; tasdiqlanganda qoldiq ayriladi, bekor qilinsa qaytadi. */
  async update(id: number, body: UpdateOrderBody) {
    // Tranzaksiyadan keyin: qoldig'i o'zgargan mahsulotlar («qoldiq kam» xabari uchun)
    let stockChange: { productIds: number[]; decreased: boolean } | null = null;
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.order.findUnique({ where: { id }, include: itemsInclude });
      if (!before) throw notFound();
      if (before.version !== body.version) {
        throw new AppException(
          HttpStatus.CONFLICT,
          OrderErrorCode.VersionConflict,
          "Bu buyurtmani boshqa menejer o'zgartirdi. Sahifani yangilang",
          undefined,
          { currentVersion: before.version, status: before.status },
        );
      }

      const data: Prisma.OrderUncheckedUpdateInput = { version: { increment: 1 } };
      const status = body.status ?? before.status;
      if (status !== before.status) {
        if (!canTransition(before.status, status)) {
          throw new AppException(
            HttpStatus.BAD_REQUEST,
            OrderErrorCode.InvalidTransition,
            `«${ORDER_STATUS_LABELS[before.status]}» holatidan «${ORDER_STATUS_LABELS[status]}»ga o'tib bo'lmaydi`,
            undefined,
            { allowed: allowedTransitions(before.status) },
          );
        }
        if (status === OrderStatus.CANCELLED && !body.cancelReason) {
          throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", [
            { field: 'cancelReason', message: 'Bekor qilish sababini yozing' },
          ]);
        }
        const now = new Date();
        data.status = status;
        if (status === OrderStatus.CONFIRMED) {
          data.confirmedAt = now;
          await this.deductStock(tx, before);
          stockChange = { productIds: productIdsOf(before), decreased: true };
        }
        if (status === OrderStatus.SHIPPED) data.shippedAt = now;
        if (status === OrderStatus.DELIVERED) data.deliveredAt = now;
        if (status === OrderStatus.CANCELLED) {
          data.cancelledAt = now;
          data.cancelReason = body.cancelReason;
          if (STOCK_DEDUCTED_STATUSES.includes(before.status)) {
            await this.returnStock(tx, before);
            stockChange = { productIds: productIdsOf(before), decreased: false };
          }
        }
      }

      if (body.adminNote !== undefined) data.adminNote = body.adminNote;
      const deliveryMethod = body.deliveryMethod === undefined ? before.deliveryMethod : body.deliveryMethod;
      const address = body.address === undefined ? before.address : body.address;
      if (deliveryMethod === 'COURIER' && !address) {
        throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", [
          { field: 'address', message: 'Kuryer uchun manzil kerak' },
        ]);
      }
      if (body.deliveryMethod !== undefined) data.deliveryMethod = body.deliveryMethod;
      if (body.address !== undefined) data.address = body.address;
      if (body.deliveryFee !== undefined) {
        data.deliveryFee = body.deliveryFee;
        data.total = before.subtotal + (body.deliveryFee ?? 0);
      }

      const after = await tx.order.update({ where: { id }, data });
      await this.audit.recordChange(
        {
          action: status !== before.status ? 'order.status' : 'order.update',
          section: 'order',
          entityId: id,
          entityLabel: `#${id}`,
          before,
          after,
          only: ['status', 'cancelReason', 'adminNote', 'deliveryFee', 'deliveryMethod', 'address', 'total'],
        },
        tx,
      );
    });
    const changed = stockChange as { productIds: number[]; decreased: boolean } | null;
    if (changed) {
      await this.lowStock.afterStockChange(changed.productIds, { notify: changed.decreased, reason: `#${id} tasdiqlandi` });
    }
    return this.get(id);
  }

  async export(filter: OrderFilter, res: Response) {
    const { status, ...rest } = filter;
    const where: Prisma.OrderWhereInput = { ...this.whereOf(rest), ...(status ? { status } : {}) };
    const total = await this.prisma.order.count({ where });
    if (total > EXPORT_LIMIT) {
      throw new AppException(HttpStatus.BAD_REQUEST, 'EXPORT_TOO_LARGE', `Juda ko'p qator (${total}). Sana oralig'ini toraytiring`, undefined, { total, limit: EXPORT_LIMIT });
    }
    const prisma = this.prisma;
    const rows = async function* () {
      const orders = inBatches((cursor, take) =>
        prisma.order.findMany({ where, orderBy: { id: 'desc' }, take, include: itemsInclude, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) }),
      );
      for await (const order of orders) {
        yield {
          number: order.id,
          createdAt: formatTashkent(order.createdAt),
          status: ORDER_STATUS_LABELS[order.status],
          customer: order.customerName,
          phone: order.customerPhone,
          address: order.address,
          items: order.items.map((item) => `${item.productName} (${item.sku}) × ${item.quantity}`).join('; '),
          subtotal: order.subtotal,
          deliveryFee: order.deliveryFee,
          total: order.total,
          source: ORDER_SOURCE_LABELS[order.source],
          utmSource: order.utmSource ?? "To'g'ridan-to'g'ri",
          utmCampaign: order.utmCampaign,
          utmContent: order.utmContent,
          fbclid: order.fbclid,
          comment: order.comment,
        };
      }
    };
    await streamXlsx(res, {
      name: 'buyurtmalar',
      sheetName: 'Buyurtmalar',
      total,
      columns: [
        { header: 'Raqam', key: 'number', width: 9 },
        { header: 'Sana (Toshkent)', key: 'createdAt', width: 18 },
        { header: 'Holat', key: 'status', width: 15 },
        { header: 'Mijoz', key: 'customer', width: 24 },
        { header: 'Telefon', key: 'phone', width: 16 },
        { header: 'Manzil', key: 'address', width: 32 },
        { header: 'Mahsulotlar', key: 'items', width: 50 },
        { header: "Mahsulotlar, so'm", key: 'subtotal', width: 16, numFmt: '#,##0' },
        { header: "Yetkazish, so'm", key: 'deliveryFee', width: 14, numFmt: '#,##0' },
        { header: "Jami, so'm", key: 'total', width: 14, numFmt: '#,##0' },
        { header: 'Manba', key: 'source', width: 18 },
        { header: 'utm_source', key: 'utmSource', width: 16 },
        { header: 'utm_campaign', key: 'utmCampaign', width: 20 },
        { header: 'utm_content', key: 'utmContent', width: 20 },
        // Meta klik ID si (TZ 4.1: buyurtma UTM va fbclid bilan) — qo'lda solishtirish uchun
        { header: 'fbclid', key: 'fbclid', width: 24 },
        { header: 'Izoh', key: 'comment', width: 30 },
      ],
      rows: rows(),
    });
  }

  // ───────────── Ichki ─────────────

  private async price(client: Tx | PrismaService, items: CreateOrderBody['items'], method: 'PICKUP' | 'COURIER' | null, zone: CreateOrderBody['deliveryZone'], locale: Locale) {
    // Tranzaksiya bitta ulanishda — so'rovlar ketma-ket
    const rows = await client.product.findMany({
      where: { id: { in: [...new Set(items.map((item) => item.productId))] } },
      select: { id: true, slug: true, sku: true, nameUz: true, nameRu: true, price: true, salePrice: true, activePromotionId: true, stock: true, isMadeToOrder: true, status: true },
    });
    const setting = await client.setting.findUnique({ where: { key: 'delivery' } });
    const products = new Map<number, PricingProduct>(rows.map(({ status, ...row }) => [row.id, { ...row, published: status === ProductStatus.PUBLISHED }]));
    const delivery = { ...DEFAULT_DELIVERY, ...(setting?.value as Partial<DeliverySettings> | null) };
    return priceCart(items, products, { method, zone, settings: delivery }, locale);
  }

  private pricingView(pricing: CartPricing) {
    return {
      items: pricing.lines.map(({ nameUz: _nameUz, ...line }) => line),
      problems: pricing.problems,
      priceChanges: pricing.priceChanges,
      itemsTotal: pricing.itemsTotal,
      discount: pricing.discount,
      subtotal: pricing.subtotal,
      deliveryFee: pricing.deliveryFee,
      deliveryNote: pricing.deliveryNote,
      total: pricing.total,
    };
  }

  /** Mijozga javob: raqam, summa, «narx o'zgardi», Meta Purchase uchun ma'lumot (shaxsiy ma'lumotsiz) */
  private async receipt(id: number, priceChanges: CartPricing['priceChanges'] = []) {
    const order = await this.prisma.order.findUniqueOrThrow({ where: { id }, include: itemsInclude });
    return {
      number: order.id,
      publicToken: order.publicToken,
      status: order.status,
      createdAt: order.createdAt,
      items: order.items.map((item) => ({
        productId: item.productId,
        sku: item.sku,
        name: item.productName,
        quantity: item.quantity,
        basePrice: item.basePrice,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
      itemsTotal: order.items.reduce((sum, item) => sum + item.basePrice * item.quantity, 0),
      discount: order.items.reduce((sum, item) => sum + (item.basePrice - item.unitPrice) * item.quantity, 0),
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
      priceChanges,
      ...(priceChanges.length ? { message: "Ba'zi mahsulotlar narxi o'zgardi — buyurtma yangi narx bilan qabul qilindi" } : {}),
      tracking: {
        eventId: order.metaEventId,
        value: order.total,
        currency: 'UZS',
        contentIds: order.items.flatMap((item) => (item.productId ? [String(item.productId)] : [])),
        numItems: order.items.reduce((sum, item) => sum + item.quantity, 0),
      },
    };
  }

  private whereOf(filter: Omit<OrderFilter, 'status'>): Prisma.OrderWhereInput {
    const where: Prisma.OrderWhereInput = {};
    if (filter.source) where.source = filter.source;
    if (filter.utmSource) where.utmSource = filter.utmSource === 'direct' ? null : filter.utmSource;
    if (filter.from || filter.to) {
      where.createdAt = {
        ...(filter.from ? { gte: fromTashkentTime(`${filter.from}T00:00`) } : {}),
        ...(filter.to ? { lt: new Date(fromTashkentTime(`${filter.to}T00:00`).getTime() + DAY_MS) } : {}),
      };
    }
    if (filter.q) {
      const digits = filter.q.replace(/\D/g, '');
      const onlyDigits = /^[\d\s+()-]+$/.test(filter.q);
      where.OR = onlyDigits && digits
        ? [...(digits.length <= 9 ? [{ id: Number(digits) }] : []), { customerPhone: { contains: digits } }]
        : [{ customerName: { contains: escapeLike(filter.q), mode: 'insensitive' } }];
    }
    return where;
  }

  /** Tasdiqlashda qoldiq ayriladi. «Buyurtma asosida» mahsulotda — bor qismi; qolganida yetmasa — 409 */
  private async deductStock(tx: Tx, order: OrderWithItems) {
    const shortages: { productId: number; name: string; requested: number; available: number }[] = [];
    const plan: { itemId: number; productId: number; amount: number }[] = [];
    for (const item of order.items) {
      if (item.productId === null) continue;
      const product = await tx.product.findUnique({ where: { id: item.productId }, select: { stock: true, isMadeToOrder: true } });
      if (!product) continue;
      const amount = product.isMadeToOrder ? Math.min(product.stock, item.quantity) : item.quantity;
      if (!product.isMadeToOrder && product.stock < item.quantity) {
        shortages.push({ productId: item.productId, name: item.productName, requested: item.quantity, available: product.stock });
        continue;
      }
      plan.push({ itemId: item.id, productId: item.productId, amount });
    }
    if (shortages.length) {
      throw new AppException(
        HttpStatus.CONFLICT,
        OrderErrorCode.InsufficientStock,
        `Qoldiq yetarli emas: ${shortages.map((short) => `${short.name} (${short.available} dona bor)`).join(', ')}`,
        undefined,
        { shortages },
      );
    }
    for (const step of plan) {
      if (step.amount > 0) {
        const { count } = await tx.product.updateMany({ where: { id: step.productId, stock: { gte: step.amount } }, data: { stock: { decrement: step.amount } } });
        if (!count) throw new AppException(HttpStatus.CONFLICT, OrderErrorCode.InsufficientStock, "Qoldiq o'zgardi. Sahifani yangilab, qayta urinib ko'ring");
      }
      await tx.orderItem.update({ where: { id: step.itemId }, data: { stockDeducted: step.amount } });
    }
  }

  /** Bekor qilinganda aynan ayrilgan miqdor qaytadi */
  private async returnStock(tx: Tx, order: OrderWithItems) {
    for (const item of order.items) {
      if (item.productId === null || item.stockDeducted === 0) continue;
      await tx.product.updateMany({ where: { id: item.productId }, data: { stock: { increment: item.stockDeducted } } });
      await tx.orderItem.update({ where: { id: item.id }, data: { stockDeducted: 0 } });
    }
  }
}
