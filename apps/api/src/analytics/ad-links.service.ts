import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import { AppException, ErrorCode, ValidationException } from '../common/errors.js';
import type { Env } from '../config/env.js';
import { SYSTEM_PAGES } from '../content/pages.service.js';
import { type AdLink, type AdLinkTarget, Prisma } from '../generated/prisma/client.js';
import { ogImageOf, parseVariants } from '../media/media.views.js';
import { MetaEventsService } from '../meta/meta-events.service.js';
import type { MetaCapiStatus } from '../meta/meta.constants.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { StorageService } from '../storage/storage.service.js';
import { AD_NAME_TOKEN, adLinkUrl, mediumFor } from './ad-link-url.js';
import type { AdLinkBody, AdLinkListQuery, AdLinkTargetInput } from './ad-links.schemas.js';
import { LandingResolver } from './landing-resolver.service.js';
import { targetKey } from './landing-target.js';
import { percent, periodRange } from './period.js';

interface ResolvedTarget {
  type: AdLinkTarget;
  key: string;
  name: string;
  path: string;
  productId: number | null;
  categoryId: number | null;
  promotionId: number | null;
  /** Reklamaga tayyorlik uchun */
  check: { ok: boolean; message: string };
  ogReady: boolean | null;
}

export interface ReadinessCheck {
  code: 'TARGET' | 'OPEN_GRAPH' | 'PIXEL' | 'DOMAIN' | 'LEGAL';
  ok: boolean;
  message: string;
}

type LinkWithTarget = AdLink & {
  product: { nameUz: string; slug: string } | null;
  category: { nameUz: string; slug: string } | null;
  promotion: { nameUz: string } | null;
};

const TARGET_LABELS: Record<AdLinkTarget, string> = {
  ORDER_PAGE: 'Buyurtma sahifasi',
  PRODUCT_PAGE: 'Mahsulot sahifasi',
  CATEGORY: 'Kategoriya',
  PROMOTION: 'Aksiya',
  HOME: 'Bosh sahifa',
};

const notFound = () => new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Havola topilmadi');
const statKey = (...parts: (string | null | undefined)[]) => parts.map((part) => (part ?? '').toLowerCase()).join('|');

/**
 * Reklama havolalari (TZ 7.4, ADM-12): mahsulot/sahifa + manba + kampaniya → tayyor UTM havola, reklamaga tayyorlik
 * va natijalar (bosish — `visit_stats`, buyurtma va tushum — UTM va tushgan sahifasi mos buyurtmalar). Faqat Administrator.
 */
@Injectable()
export class AdLinksService {
  private readonly siteUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly storage: StorageService,
    private readonly landing: LandingResolver,
    private readonly meta: MetaEventsService,
    config: ConfigService<Env, true>,
  ) {
    this.siteUrl = config.get('SITE_URL', { infer: true }).replace(/\/+$/, '');
  }

  /** Saqlamasdan: tayyor havola va reklamaga tayyorlik (forma o'zgarganda) */
  async preview(body: AdLinkBody) {
    const target = await this.resolveTarget(body.target);
    const utm = this.utmOf(body);
    return {
      url: adLinkUrl(this.siteUrl, body.locale, target.path, utm),
      target: { type: target.type, typeLabel: TARGET_LABELS[target.type], name: target.name, path: target.path },
      locale: body.locale,
      utm: { ...utm, content: utm.content || null },
      readiness: await this.readiness(target),
    };
  }

  /** Saqlash. Bir xil havola (sahifa, til, manba, kampaniya, e'lon nomi) ikkinchi marta yaratilmaydi — o'sha qaytadi */
  async create(body: AdLinkBody) {
    const target = await this.resolveTarget(body.target);
    const utm = this.utmOf(body);
    const unique = { targetKey: target.key, locale: body.locale, utmSource: utm.source, utmMedium: utm.medium, utmCampaign: utm.campaign, utmContent: utm.content };
    const include = { product: { select: { nameUz: true, slug: true } }, category: { select: { nameUz: true, slug: true } }, promotion: { select: { nameUz: true } } } as const;
    const find = () => this.prisma.adLink.findUnique({ where: { targetKey_locale_utmSource_utmMedium_utmCampaign_utmContent: unique }, include });

    let link = await find();
    let created = false;
    if (!link) {
      try {
        link = await this.prisma.$transaction(async (tx) => {
          const row = await tx.adLink.create({
            data: { ...unique, targetType: target.type, targetName: target.name.slice(0, 200), productId: target.productId, categoryId: target.categoryId, promotionId: target.promotionId },
            include,
          });
          await this.audit.record(
            { action: 'adLink.create', section: 'adLink', entityId: row.id, entityLabel: `${target.name} · ${utm.source} / ${utm.campaign}`, changes: { url: this.urlOf(row) } },
            tx,
          );
          return row;
        });
        created = true;
      } catch (error) {
        // Shu orada boshqa so'rov xuddi shu havolani yaratdi
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
        link = await find();
      }
    }
    return { ...this.view(link!), created, readiness: await this.readiness(target) };
  }

  /** Havolalar va natijalari davr bo'yicha (yangisi tepada) */
  async list(query: AdLinkListQuery) {
    const period = periodRange(query.period);
    const [links, visits, orders] = await Promise.all([
      this.prisma.adLink.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { product: { select: { nameUz: true, slug: true } }, category: { select: { nameUz: true, slug: true } }, promotion: { select: { nameUz: true } } },
      }),
      this.prisma.$queryRaw<{ target: string; utm_source: string; utm_medium: string; utm_campaign: string; visits: bigint }[]>`
        SELECT target, utm_source, utm_medium, utm_campaign, sum(visits)::bigint AS visits FROM visit_stats
        WHERE day >= ${period.from}::date AND day <= ${period.to}::date
        GROUP BY 1, 2, 3, 4`,
      this.prisma.order.findMany({
        where: { createdAt: { gte: period.start, lt: period.end }, utmSource: { not: null } },
        select: { utmSource: true, utmMedium: true, utmCampaign: true, landingPath: true, total: true, status: true },
      }),
    ]);

    const clicks = new Map<string, number>();
    for (const row of visits) {
      const key = statKey(row.target, row.utm_source, row.utm_medium, row.utm_campaign);
      clicks.set(key, (clicks.get(key) ?? 0) + Number(row.visits));
    }
    // Buyurtma havolaga tegishli: UTM (source, medium, campaign) va mijoz tushgan sahifa mos
    const targets = await this.landing.resolve(orders.map((order) => order.landingPath));
    const results = new Map<string, { orders: number; revenue: number }>();
    for (const order of orders) {
      const key = statKey(targets.get(order.landingPath ?? '') ?? '', order.utmSource, order.utmMedium, order.utmCampaign);
      const result = results.get(key) ?? { orders: 0, revenue: 0 };
      result.orders += 1;
      if (order.status !== 'CANCELLED') result.revenue += order.total;
      results.set(key, result);
    }

    const items = links.map((link) => {
      const key = statKey(link.targetKey, link.utmSource, link.utmMedium, link.utmCampaign);
      const stat = results.get(key) ?? { orders: 0, revenue: 0 };
      const linkClicks = clicks.get(key) ?? 0;
      return { ...this.view(link), stats: { clicks: linkClicks, orders: stat.orders, revenue: stat.revenue, conversion: percent(stat.orders, linkClicks) } };
    });
    const totals = items.reduce((sum, item) => ({ clicks: sum.clicks + item.stats.clicks, orders: sum.orders + item.stats.orders, revenue: sum.revenue + item.stats.revenue }), {
      clicks: 0,
      orders: 0,
      revenue: 0,
    });
    return { period: { key: period.key, from: period.from, to: period.to }, items, totals: { ...totals, conversion: percent(totals.orders, totals.clicks) } };
  }

  async remove(id: number) {
    await this.prisma.$transaction(async (tx) => {
      const link = await tx.adLink.findUnique({ where: { id } });
      if (!link) throw notFound();
      await tx.adLink.delete({ where: { id } });
      await this.audit.record({ action: 'adLink.delete', section: 'adLink', entityId: id, entityLabel: `${link.targetName} · ${link.utmSource} / ${link.utmCampaign}` }, tx);
    });
  }

  // ───────────── Ichki ─────────────

  private utmOf(body: AdLinkBody) {
    return {
      source: body.source,
      medium: mediumFor(body.source),
      campaign: body.campaign,
      // Telegram — o'z posti, e'lon nomi yo'q
      content: body.adName && body.source !== 'telegram' ? AD_NAME_TOKEN : '',
    };
  }

  private async resolveTarget(input: AdLinkTargetInput): Promise<ResolvedTarget> {
    const base = { productId: null, categoryId: null, promotionId: null, ogReady: null };
    switch (input.type) {
      case 'ORDER_PAGE':
      case 'PRODUCT_PAGE': {
        const product = await this.prisma.product.findUnique({
          where: { id: input.productId },
          select: { id: true, nameUz: true, slug: true, status: true, stock: true, isMadeToOrder: true, images: { orderBy: { position: 'asc' }, take: 1, select: { media: { select: { variants: true } } } } },
        });
        if (!product) throw new ValidationException([{ field: 'target.productId', message: 'Mahsulot topilmadi' }]);
        const order = input.type === 'ORDER_PAGE';
        const check =
          product.status !== 'PUBLISHED'
            ? { ok: false, message: `Mahsulot ${product.status === 'HIDDEN' ? 'yashirilgan' : 'qoralamada'} — saytda ochilmaydi` }
            : product.stock > 0
              ? { ok: true, message: `Mahsulot sotuvda — ${product.stock} dona` }
              : product.isMadeToOrder
                ? { ok: true, message: 'Mahsulot buyurtma asosida sotiladi' }
                : { ok: false, message: 'Mahsulot qolmagan — sahifada «Tugadi» chiqadi, buyurtma olinmaydi' };
        const media = product.images[0]?.media;
        return {
          ...base,
          type: input.type,
          key: order ? targetKey.order(product.id) : targetKey.product(product.id),
          name: product.nameUz,
          path: `/${order ? 'order' : 'product'}/${product.slug}`,
          productId: product.id,
          check,
          ogReady: Boolean(media && ogImageOf(parseVariants(media.variants), this.storage)),
        };
      }
      case 'CATEGORY': {
        const category = await this.prisma.category.findUnique({ where: { id: input.categoryId }, select: { id: true, nameUz: true, slug: true, isVisible: true } });
        if (!category) throw new ValidationException([{ field: 'target.categoryId', message: 'Kategoriya topilmadi' }]);
        return {
          ...base,
          type: 'CATEGORY',
          key: targetKey.category(category.id),
          name: category.nameUz,
          path: `/catalog/${category.slug}`,
          categoryId: category.id,
          check: category.isVisible ? { ok: true, message: 'Kategoriya saytda koʻrinadi' } : { ok: false, message: 'Kategoriya yashirilgan — saytda ochilmaydi' },
        };
      }
      case 'PROMOTION': {
        const promotion = await this.prisma.promotion.findUnique({ where: { id: input.promotionId }, select: { id: true, nameUz: true, status: true } });
        if (!promotion) throw new ValidationException([{ field: 'target.promotionId', message: 'Aksiya topilmadi' }]);
        return {
          ...base,
          type: 'PROMOTION',
          key: targetKey.promotion(promotion.id),
          name: promotion.nameUz,
          path: `/promotions?promotion=${promotion.id}`,
          promotionId: promotion.id,
          check: promotion.status === 'ACTIVE' ? { ok: true, message: 'Aksiya hozir faol' } : { ok: false, message: 'Aksiya hozir faol emas — sahifada chegirma koʻrinmaydi' },
        };
      }
      case 'HOME':
        return { ...base, type: 'HOME', key: targetKey.home(), name: TARGET_LABELS.HOME, path: '', check: { ok: true, message: 'Bosh sahifa' } };
    }
  }

  /** Reklamaga tayyorlik (dizayndagi ro'yxat): hammasi ok — `ready: true` */
  private async readiness(target: ResolvedTarget) {
    const [meta, capi, shop, legalPages] = await Promise.all([
      this.settings.get('meta') as Promise<MetaReadinessSettings>,
      this.meta.status(),
      this.settings.raw('shop'),
      this.prisma.page.count({ where: { slug: { in: [SYSTEM_PAGES.offer, SYSTEM_PAGES.privacy] }, status: 'PUBLISHED' } }),
    ]);
    const checks: ReadinessCheck[] = [{ code: 'TARGET', ...target.check }];
    if (target.ogReady !== null) {
      checks.push({
        code: 'OPEN_GRAPH',
        ok: target.ogReady,
        message: target.ogReady ? 'Rasm, nom va narx havolada chiqadi (Open Graph)' : 'Mahsulot rasmi yoʻq yoki hali siqilmoqda — havolada rasm chiqmaydi',
      });
    }
    checks.push({ code: 'PIXEL', ...pixelCheck(meta, capi) });
    checks.push({
      code: 'DOMAIN',
      ok: Boolean(meta.domainVerification),
      message: meta.domainVerification ? 'Domen tasdiqlash kodi kiritilgan (Meta Business Manager)' : 'Domen tasdiqlash kodi kiritilmagan (Sozlamalar › Meta)',
    });
    const legalOk = legalPages === 2 && Boolean(shop.phone);
    checks.push({
      code: 'LEGAL',
      ok: legalOk,
      message: legalOk ? 'Sahifada aloqa, oferta va maxfiylik siyosati bor' : 'Oferta, maxfiylik siyosati (nashr etilgan) yoki doʻkon telefoni yetishmaydi',
    });
    return { ready: checks.every((check) => check.ok), checks };
  }

  /** Joriy slug bilan havola; sahifa o'chirilgan bo'lsa — null */
  private pathOf(link: LinkWithTarget): string | null {
    switch (link.targetType) {
      case 'ORDER_PAGE':
        return link.product ? `/order/${link.product.slug}` : null;
      case 'PRODUCT_PAGE':
        return link.product ? `/product/${link.product.slug}` : null;
      case 'CATEGORY':
        return link.category ? `/catalog/${link.category.slug}` : null;
      case 'PROMOTION':
        return link.promotion ? `/promotions?promotion=${link.promotionId}` : null;
      case 'HOME':
        return '';
    }
  }

  private urlOf(link: LinkWithTarget): string | null {
    const path = this.pathOf(link);
    return path === null ? null : adLinkUrl(this.siteUrl, link.locale, path, { source: link.utmSource, medium: link.utmMedium, campaign: link.utmCampaign, content: link.utmContent });
  }

  private view(link: LinkWithTarget) {
    const path = this.pathOf(link);
    return {
      id: link.id,
      /** null — mahsulot/kategoriya/aksiya o'chirilgan (natijalar saqlanadi) */
      url: this.urlOf(link),
      target: {
        type: link.targetType,
        typeLabel: TARGET_LABELS[link.targetType],
        name: link.product?.nameUz ?? link.category?.nameUz ?? link.promotion?.nameUz ?? link.targetName,
        path,
        exists: path !== null,
      },
      locale: link.locale,
      utm: { source: link.utmSource, medium: link.utmMedium, campaign: link.utmCampaign, content: link.utmContent || null },
      createdAt: link.createdAt,
    };
  }
}

type MetaReadinessSettings = {
  pixelId: string | null;
  domainVerification: string | null;
  capiToken: { set: boolean; unreadable: boolean };
};

/** Conversions API ishlamayapti (navbat ishchisi yozgan holat) — server Purchase Meta'ga yetmaydi */
const CAPI_FAILING: Record<NonNullable<MetaCapiStatus['kind']>, string> = {
  TOKEN: "Conversions API tokeni notoʻgʻri yoki muddati oʻtgan — buyurtmalar (Purchase) Meta'ga yetmayapti. Sozlamalar › Meta'da yangi token kiriting",
  REQUEST: "Meta server hodisalarini qabul qilmayapti — Sozlamalar › Meta'da Pixel ID va Test Events kodini tekshiring",
  TEMPORARY: "Meta Conversions API javob bermayapti — server hodisalari yetmayapti, yuborilmaganlari xato roʻyxatida (Sozlamalar › Meta)",
};

/**
 * Pixel va Conversions API (ADM-12 Q: haqiqiy holat): kiritilganining o'zi yetmaydi — token o'qiladimi
 * (server kaliti almashsa o'qilmaydi) va Meta hodisalarni qabul qilyaptimi (`GET /admin/meta/capi` holati).
 */
function pixelCheck(meta: MetaReadinessSettings, capi: MetaCapiStatus): { ok: boolean; message: string } {
  if (!meta.pixelId) return { ok: false, message: 'Meta Pixel ID kiritilmagan (Sozlamalar › Meta)' };
  if (meta.capiToken.unreadable) {
    return { ok: false, message: "Conversions API tokenini oʻqib boʻlmadi (server kaliti almashgan) — Sozlamalar › Meta'da qayta kiriting" };
  }
  if (!meta.capiToken.set) return { ok: false, message: 'Conversions API tokeni kiritilmagan (Sozlamalar › Meta)' };
  if (capi.state === 'FAILING') return { ok: false, message: CAPI_FAILING[capi.kind ?? 'TEMPORARY'] };
  return { ok: true, message: 'Meta Pixel va Conversions API ulangan' };
}
