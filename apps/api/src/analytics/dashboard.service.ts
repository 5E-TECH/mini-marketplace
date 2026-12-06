import { Injectable } from '@nestjs/common';
import { TASHKENT_TIME_ZONE } from '../common/time.js';
import { thumbnailUrl } from '../media/media.views.js';
import { ORDER_STATUS_LABELS } from '../orders/order-status.js';
import { ORDER_SOURCE_LABELS, utmLabel } from '../orders/order-telegram.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { daysOf, percent, type PeriodKey, periodRange, weekdayOf } from './period.js';

interface Totals {
  orders: number;
  cancelled: number;
  revenue: number;
}

const DIRECT_LABEL = "To'g'ridan-to'g'ri";
const TOP_PRODUCTS = 5;
const LATEST_ORDERS = 5;

/**
 * Dashboard raqamlari (BE-14). Buyurtmalar ro'yxati bilan bir xil qoidalar:
 * - **buyurtmalar soni** — davrda yaratilgan hamma buyurtmalar (bekor qilinganlar ham; ro'yxatning `from/to` filtri bilan teng);
 * - **tushum** — bekor qilinmagan buyurtmalar `total` yig'indisi;
 * - **konversiya** — buyurtmalar / mahsulot ko'rishlari (ko'rish yo'q bo'lsa — null);
 * - kunlar — Toshkent vaqti bo'yicha.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async summary(key: PeriodKey, now = new Date()) {
    const period = periodRange(key, now);
    const today = periodRange('today', now);
    const [current, previous, todayCounts, awaiting, chart, sources, views, previousViews, topProducts, latestOrders] = await Promise.all([
      this.totals(period.start, period.end),
      this.totals(period.previous.start, period.previous.end),
      this.todayCounts(today.previous.start, today.start, today.end),
      this.prisma.order.count({ where: { status: 'NEW' } }),
      this.chart(period),
      this.sources(period.start, period.end),
      this.views(period.from, period.to),
      this.views(period.previous.from, period.previous.to),
      this.topProducts(period),
      this.latestOrders(),
    ]);

    return {
      period: { key, days: period.days, from: period.from, to: period.to, previousFrom: period.previous.from, previousTo: period.previous.to, timeZone: TASHKENT_TIME_ZONE },
      /** Bugun va kecha — davrdan qat'i nazar (kartadagi «Kecha: 17») */
      today: todayCounts,
      orders: { count: current.orders, cancelled: current.cancelled, previous: previous.orders },
      revenue: { amount: current.revenue, previous: previous.revenue },
      /** «Yangi» holatdagi hamma buyurtmalar — ro'yxatning `status=NEW` filtri bilan teng */
      awaiting: { count: awaiting },
      views: { count: views, previous: previousViews },
      conversion: { rate: percent(current.orders, views), previous: percent(previous.orders, previousViews) },
      chart,
      sources,
      topProducts,
      latestOrders,
      generatedAt: now,
    };
  }

  private async totals(start: Date, end: Date): Promise<Totals> {
    const [row] = await this.prisma.$queryRaw<{ orders: number; cancelled: number; revenue: bigint }[]>`
      SELECT count(*)::int AS orders,
             count(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled,
             COALESCE(sum(total) FILTER (WHERE status <> 'CANCELLED'), 0)::bigint AS revenue
      FROM orders WHERE created_at >= ${start} AND created_at < ${end}`;
    return { orders: row.orders, cancelled: row.cancelled, revenue: Number(row.revenue) };
  }

  private async todayCounts(yesterdayStart: Date, todayStart: Date, end: Date) {
    const [row] = await this.prisma.$queryRaw<{ today: number; yesterday: number }[]>`
      SELECT count(*) FILTER (WHERE created_at >= ${todayStart})::int AS today,
             count(*) FILTER (WHERE created_at < ${todayStart})::int AS yesterday
      FROM orders WHERE created_at >= ${yesterdayStart} AND created_at < ${end}`;
    return { orders: row.today, yesterday: row.yesterday };
  }

  /** Grafik: bugun — soatlar bo'yicha (0–23), 7/30 kun — kunlar bo'yicha. Buyurtma yo'q oraliq — 0 */
  private async chart(period: ReturnType<typeof periodRange>) {
    const hourly = period.key === 'today';
    const rows = await this.prisma.$queryRaw<{ bucket: string; orders: number; revenue: bigint }[]>`
      SELECT to_char(created_at AT TIME ZONE ${TASHKENT_TIME_ZONE}, ${hourly ? 'HH24' : 'YYYY-MM-DD'}) AS bucket,
             count(*)::int AS orders,
             COALESCE(sum(total) FILTER (WHERE status <> 'CANCELLED'), 0)::bigint AS revenue
      FROM orders WHERE created_at >= ${period.start} AND created_at < ${period.end}
      GROUP BY 1`;
    const byBucket = new Map(rows.map((row) => [row.bucket, row]));
    const buckets = hourly ? Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0')) : daysOf(period.from, period.to);
    const items = buckets.map((bucket) => {
      const row = byBucket.get(bucket);
      return {
        key: bucket,
        label: hourly ? `${bucket}:00` : weekdayOf(bucket),
        ...(hourly ? {} : { date: bucket, isToday: bucket === period.to }),
        orders: row?.orders ?? 0,
        revenue: Number(row?.revenue ?? 0),
      };
    });
    const peak = items.reduce<(typeof items)[number] | null>((best, item) => (item.orders > (best?.orders ?? 0) ? item : best), null);
    return { unit: hourly ? ('hour' as const) : ('day' as const), items, peak: peak && { key: peak.key, label: peak.label, orders: peak.orders } };
  }

  /** Reklama manbalari: utm_source + utm_campaign; UTM'siz — «To'g'ridan-to'g'ri». Yig'indisi = davr jami */
  private async sources(start: Date, end: Date) {
    const rows = await this.prisma.$queryRaw<{ utm_source: string | null; utm_campaign: string | null; orders: number; revenue: bigint }[]>`
      SELECT utm_source, utm_campaign, count(*)::int AS orders,
             COALESCE(sum(total) FILTER (WHERE status <> 'CANCELLED'), 0)::bigint AS revenue
      FROM orders WHERE created_at >= ${start} AND created_at < ${end}
      GROUP BY utm_source, utm_campaign`;
    const groups = new Map<string, { key: string; source: string | null; campaign: string | null; label: string; orders: number; revenue: number }>();
    for (const row of rows) {
      const direct = !row.utm_source;
      const key = direct ? 'direct' : `${row.utm_source}|${row.utm_campaign ?? ''}`;
      const group = groups.get(key) ?? {
        key,
        source: direct ? null : row.utm_source,
        campaign: direct ? null : row.utm_campaign,
        label: direct ? DIRECT_LABEL : utmLabel({ utmSource: row.utm_source, utmCampaign: row.utm_campaign }),
        orders: 0,
        revenue: 0,
      };
      group.orders += row.orders;
      group.revenue += Number(row.revenue);
      groups.set(key, group);
    }
    const list = [...groups.values()];
    const total = list.reduce((sum, group) => ({ orders: sum.orders + group.orders, revenue: sum.revenue + group.revenue }), { orders: 0, revenue: 0 });
    return {
      items: list
        .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue || a.label.localeCompare(b.label))
        .map((group) => ({
          ...group,
          share: percent(group.orders, total.orders),
          /** Buyurtmalar ro'yxatiga o'tish: `GET /admin/orders?utmSource=…` (`direct` — UTMsiz) */
          utmSourceFilter: group.source ?? 'direct',
        })),
      total,
    };
  }

  private async views(from: string, to: string): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ views: bigint }[]>`
      SELECT COALESCE(sum(views), 0)::bigint AS views FROM product_view_stats WHERE day >= ${from}::date AND day <= ${to}::date`;
    return Number(row.views);
  }

  /** Eng ko'p ko'rilgan mahsulotlar (davrda) va shu davrdagi buyurtmalar soni */
  private async topProducts(period: ReturnType<typeof periodRange>) {
    const top = await this.prisma.$queryRaw<{ product_id: number; views: bigint }[]>`
      SELECT product_id, sum(views)::bigint AS views FROM product_view_stats
      WHERE day >= ${period.from}::date AND day <= ${period.to}::date
      GROUP BY product_id ORDER BY 2 DESC, 1 ASC LIMIT ${TOP_PRODUCTS}`;
    if (!top.length) return [];
    const ids = top.map((row) => row.product_id);
    const [products, orders] = await Promise.all([
      this.prisma.product.findMany({
        where: { id: { in: ids } },
        select: { id: true, nameUz: true, slug: true, status: true, images: { orderBy: { position: 'asc' }, take: 1, select: { media: { select: { storageKey: true, variants: true } } } } },
      }),
      this.prisma.$queryRaw<{ product_id: number; orders: number }[]>`
        SELECT oi.product_id, count(DISTINCT oi.order_id)::int AS orders
        FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE oi.product_id = ANY(${ids}::int[]) AND o.created_at >= ${period.start} AND o.created_at < ${period.end}
        GROUP BY oi.product_id`,
    ]);
    const byId = new Map(products.map((product) => [product.id, product]));
    const ordersById = new Map(orders.map((row) => [row.product_id, row.orders]));
    return top.flatMap((row) => {
      const product = byId.get(row.product_id);
      if (!product) return [];
      const image = product.images[0]?.media;
      return [
        {
          id: product.id,
          name: product.nameUz,
          slug: product.slug,
          status: product.status,
          thumbnailUrl: image ? thumbnailUrl(image, this.storage) : null,
          views: Number(row.views),
          orders: ordersById.get(product.id) ?? 0,
        },
      ];
    });
  }

  /** So'nggi buyurtmalar (davrdan qat'i nazar) — telefon va manzilsiz */
  private async latestOrders() {
    const orders = await this.prisma.order.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: LATEST_ORDERS,
      select: { id: true, createdAt: true, customerName: true, total: true, status: true, source: true, utmSource: true, utmCampaign: true },
    });
    return orders.map((order) => ({
      id: order.id,
      number: order.id,
      createdAt: order.createdAt,
      customerName: order.customerName,
      total: order.total,
      status: order.status,
      statusLabel: ORDER_STATUS_LABELS[order.status],
      sourceLabel: ORDER_SOURCE_LABELS[order.source],
      utm: utmLabel(order),
    }));
  }
}
