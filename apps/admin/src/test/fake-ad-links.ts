import { vi } from 'vitest';
import type { AdLinkInput, AdLinkItem, AdLinkStats, ReadinessCheck } from '@/api/ad-links';
import { addDays, tashkentDay } from '@/sections/dashboard/format';
import { AD_NAME_TOKEN, mediumFor, normalizeCampaign } from '@/sections/products/form/ad-link';
import type { FakeApiState } from './fake-api';

/**
 * Reklama havolalari API'sining soxta nusxasi (apps/api/src/analytics/ad-links.service.ts bilan bir xil shakl va
 * qoidalar): preview (tayyorlik), saqlash (takror — `created: false`), ro'yxat natijalari bilan, o'chirish; sahifa
 * tanlash uchun mahsulot qidiruvi, kategoriyalar va aksiyalar. `installFakeApi` dan keyin o'rnatiladi.
 * Natijalar (`stats`) testda qo'lda o'zgartiriladi — saytdagi bosish va buyurtma (`recordVisit`, `recordOrder`).
 */

/** Admin testlaridagi `VITE_SITE_URL` (config.siteUrl) bilan bir xil — API va admin bitta sayt manzilida */
export const FAKE_SITE = 'http://localhost:3000';

export interface FakeAdProduct {
  id: number;
  nameUz: string;
  sku: string;
  slug: string;
  status: 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
  stock: number;
  hasImage: boolean;
}

export interface FakeAdLinksState {
  products: FakeAdProduct[];
  categories: { id: number; nameUz: string; slug: string; isVisible: boolean; children?: FakeAdCategory[] }[];
  promotions: { id: number; nameUz: string; status: 'ACTIVE' | 'SCHEDULED' | 'ENDED' | 'DISABLED' }[];
  meta: { pixelId: string | null; capiToken: boolean; domainVerification: string | null };
  legal: boolean;
  links: (Omit<AdLinkItem, 'stats'> & { key: string })[];
  /** Natijalar kaliti: `order:12|instagram|paid_social|kuzgi_aksiya` (API `statKey`, utm_content'siz) */
  stats: Map<string, Omit<AdLinkStats, 'conversion'>>;
  /** `POST /admin/ad-links {…}` */
  bodies: { method: string; path: string; body: unknown }[];
  calls: string[];
  /** Keyingi so'rovlar shu xato bilan (`{ path: 'preview', status: 500 }`); `pages` — sahifa tanlovidagi ro'yxatlar */
  fail: { path: 'preview' | 'list' | 'create' | 'delete' | 'pages'; status: number; message: string } | null;
}

type FakeAdCategory = { id: number; nameUz: string; slug: string; isVisible: boolean };

const TYPE_LABEL = {
  ORDER_PAGE: 'Buyurtma sahifasi',
  PRODUCT_PAGE: 'Mahsulot sahifasi',
  CATEGORY: 'Kategoriya',
  PROMOTION: 'Aksiya',
  HOME: 'Bosh sahifa',
} as const;

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const apiError = (status: number, code: string, message: string, extra: object = {}) =>
  json(status, { statusCode: status, code, message, path: '/', requestId: 'test', timestamp: '', ...extra });

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);

export function makeAdProduct(id: number, patch: Partial<FakeAdProduct> = {}): FakeAdProduct {
  return {
    id,
    nameUz: `Mahsulot ${id}`,
    sku: `NF-${1000 + id}`,
    slug: `mahsulot-${id}`,
    status: 'PUBLISHED',
    stock: 12,
    hasImage: true,
    ...patch,
  };
}

/**
 * `pages: false` — faqat `/admin/ad-links` (mahsulot formasi testida: mahsulotlar o'sha soxta API'dan,
 * shu yerda — faqat tayyorlik uchun ro'yxat `products`).
 */
export function installFakeAdLinks(
  api: FakeApiState,
  initial: Partial<FakeAdLinksState> = {},
  { pages = true }: { pages?: boolean } = {},
): FakeAdLinksState {
  const state: FakeAdLinksState = {
    products: [makeAdProduct(12, { nameUz: 'Paxta futbolka, oversize', slug: 'paxta-futbolka-oversize' })],
    categories: [
      {
        id: 3,
        nameUz: 'Kiyim',
        slug: 'kiyim',
        isVisible: true,
        children: [{ id: 7, nameUz: 'Futbolkalar', slug: 'futbolkalar', isVisible: true }],
      },
    ],
    promotions: [{ id: 4, nameUz: 'Kuzgi aksiya', status: 'ACTIVE' }],
    meta: { pixelId: '1234567890', capiToken: true, domainVerification: 'abc123' },
    legal: true,
    links: [],
    stats: new Map(),
    bodies: [],
    calls: [],
    fail: null,
    ...initial,
  };
  let nextId = Math.max(0, ...state.links.map((link) => link.id)) + 1;
  const base = globalThis.fetch;

  type Resolved = {
    key: string;
    name: string;
    path: string;
    check: { ok: boolean; message: string };
    og: boolean | null;
  };

  function resolve(target: AdLinkInput['target']): Resolved | { error: Response } {
    const invalid = (field: string, message: string) => ({
      error: apiError(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri to'ldirilgan", { fields: [{ field, message }] }),
    });
    switch (target.type) {
      case 'ORDER_PAGE':
      case 'PRODUCT_PAGE': {
        const product = state.products.find((item) => item.id === target.productId);
        if (!product) return invalid('target.productId', 'Mahsulot topilmadi');
        const order = target.type === 'ORDER_PAGE';
        const check =
          product.status !== 'PUBLISHED'
            ? {
                ok: false,
                message: `Mahsulot ${product.status === 'HIDDEN' ? 'yashirilgan' : 'qoralamada'} — saytda ochilmaydi`,
              }
            : product.stock > 0
              ? { ok: true, message: `Mahsulot sotuvda — ${product.stock} dona` }
              : { ok: false, message: 'Mahsulot qolmagan — sahifada «Tugadi» chiqadi, buyurtma olinmaydi' };
        return {
          key: `${order ? 'order' : 'product'}:${product.id}`,
          name: product.nameUz,
          path: `/${order ? 'order' : 'product'}/${product.slug}`,
          check,
          og: product.hasImage,
        };
      }
      case 'CATEGORY': {
        const all = state.categories.flatMap((parent) => [parent, ...(parent.children ?? [])]);
        const category = all.find((item) => item.id === target.categoryId);
        if (!category) return invalid('target.categoryId', 'Kategoriya topilmadi');
        return {
          key: `category:${category.id}`,
          name: category.nameUz,
          path: `/catalog/${category.slug}`,
          // API (ad-links.service `resolveTarget`) kabi — faqat kategoriyaning o'zi; ota kategoriya hali tekshirilmaydi
          check: category.isVisible
            ? { ok: true, message: 'Kategoriya saytda koʻrinadi' }
            : { ok: false, message: 'Kategoriya yashirilgan — saytda ochilmaydi' },
          og: null,
        };
      }
      case 'PROMOTION': {
        const promotion = state.promotions.find((item) => item.id === target.promotionId);
        if (!promotion) return invalid('target.promotionId', 'Aksiya topilmadi');
        return {
          key: `promotion:${promotion.id}`,
          name: promotion.nameUz,
          path: `/promotions?promotion=${promotion.id}`,
          check:
            promotion.status === 'ACTIVE'
              ? { ok: true, message: 'Aksiya hozir faol' }
              : { ok: false, message: 'Aksiya hozir faol emas — sahifada chegirma koʻrinmaydi' },
          og: null,
        };
      }
      case 'HOME':
        return { key: 'home', name: 'Bosh sahifa', path: '', check: { ok: true, message: 'Bosh sahifa' }, og: null };
    }
  }

  function readiness(target: Resolved) {
    const checks: ReadinessCheck[] = [{ code: 'TARGET', ...target.check }];
    if (target.og !== null) {
      checks.push({
        code: 'OPEN_GRAPH',
        ok: target.og,
        message: target.og
          ? 'Rasm, nom va narx havolada chiqadi (Open Graph)'
          : 'Mahsulot rasmi yoʻq yoki hali siqilmoqda — havolada rasm chiqmaydi',
      });
    }
    const { meta } = state;
    checks.push({
      code: 'PIXEL',
      ok: Boolean(meta.pixelId && meta.capiToken),
      message: !meta.pixelId
        ? 'Meta Pixel ID kiritilmagan (Sozlamalar › Meta)'
        : meta.capiToken
          ? 'Meta Pixel va Conversions API ulangan'
          : 'Conversions API tokeni kiritilmagan (Sozlamalar › Meta)',
    });
    checks.push({
      code: 'DOMAIN',
      ok: Boolean(meta.domainVerification),
      message: meta.domainVerification
        ? 'Domen tasdiqlash kodi kiritilgan (Meta Business Manager)'
        : 'Domen tasdiqlash kodi kiritilmagan (Sozlamalar › Meta)',
    });
    checks.push({
      code: 'LEGAL',
      ok: state.legal,
      message: state.legal
        ? 'Sahifada aloqa, oferta va maxfiylik siyosati bor'
        : 'Oferta, maxfiylik siyosati (nashr etilgan) yoki doʻkon telefoni yetishmaydi',
    });
    return { ready: checks.every((check) => check.ok), checks };
  }

  /** Body'ni API sxemasidek tekshiradi */
  function parse(body: AdLinkInput): { campaign: string } | { error: Response } {
    const campaign = normalizeCampaign(String(body.campaign ?? '').trim());
    if (!campaign) {
      return {
        error: apiError(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri to'ldirilgan", {
          fields: [{ field: 'campaign', message: 'Kampaniya nomida kamida bitta harf yoki raqam boʻlsin' }],
        }),
      };
    }
    return { campaign };
  }

  function utmOf(body: AdLinkInput, campaign: string) {
    const source = body.source;
    return {
      source,
      medium: mediumFor(source),
      campaign,
      content: body.adName !== false && source !== 'telegram' ? AD_NAME_TOKEN : null,
    };
  }

  const urlOf = (locale: string, path: string, utm: ReturnType<typeof utmOf>) => {
    const params = [`utm_source=${utm.source}`, `utm_medium=${utm.medium}`, `utm_campaign=${utm.campaign}`];
    if (utm.content) params.push(`utm_content=${utm.content}`);
    return `${FAKE_SITE}/${locale}${path}${path.includes('?') ? '&' : '?'}${params.join('&')}`;
  };

  const statKey = (key: string, utm: { source: string; medium: string; campaign: string }) =>
    [key, utm.source, utm.medium, utm.campaign].join('|');

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const path = url.pathname;
    const handled =
      path.startsWith('/admin/ad-links') ||
      (pages &&
        ((path === '/admin/products' && method === 'GET') ||
          (/^\/admin\/products\/\d+$/.test(path) && method === 'GET') ||
          path === '/admin/categories' ||
          path === '/admin/promotions'));
    if (!handled || !api.me || api.me === 'down') return base(input, init);
    state.calls.push(`${method} ${path}${url.search}`);
    const body = init.body ? (JSON.parse(String(init.body)) as AdLinkInput) : undefined;
    if (method !== 'GET') state.bodies.push({ method, path, body });

    // Faqat Administrator (API — `@Roles` yo'q)
    if (path.startsWith('/admin/ad-links') && api.me.role !== 'ADMIN') {
      return apiError(403, 'FORBIDDEN', "Bu bo'lim uchun ruxsat yo'q");
    }
    const failing = (name: NonNullable<FakeAdLinksState['fail']>['path']) =>
      state.fail?.path === name ? apiError(state.fail.status, 'INTERNAL', state.fail.message) : null;

    if (path === '/admin/products' || path === '/admin/categories' || path === '/admin/promotions') {
      const failed = failing('pages');
      if (failed) return failed;
    }
    if (path === '/admin/products') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const items = state.products.filter(
        (item) => !q || item.nameUz.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q),
      );
      return json(200, { items, total: items.length, page: 1, pageSize: 20 });
    }
    const productMatch = /^\/admin\/products\/(\d+)$/.exec(path);
    if (productMatch) {
      const product = state.products.find((item) => item.id === Number(productMatch[1]));
      return product ? json(200, product) : apiError(404, 'NOT_FOUND', 'Mahsulot topilmadi');
    }
    if (path === '/admin/categories') return json(200, { items: state.categories, totals: {} });
    if (path === '/admin/promotions') {
      return json(200, {
        items: state.promotions.map((item) => ({
          ...item,
          statusLabel: { ACTIVE: 'Faol', SCHEDULED: 'Rejalashtirilgan', ENDED: 'Tugagan', DISABLED: 'Oʻchirilgan' }[
            item.status
          ],
        })),
      });
    }

    if (path === '/admin/ad-links/preview' && method === 'POST' && body) {
      const failed = failing('preview');
      if (failed) return failed;
      const target = resolve(body.target);
      if ('error' in target) return target.error;
      const parsed = parse(body);
      if ('error' in parsed) return parsed.error;
      const utm = utmOf(body, parsed.campaign);
      return json(200, {
        url: urlOf(body.locale ?? 'uz', target.path, utm),
        target: {
          type: body.target.type,
          typeLabel: TYPE_LABEL[body.target.type],
          name: target.name,
          path: target.path,
        },
        locale: body.locale ?? 'uz',
        utm,
        readiness: readiness(target),
      });
    }

    if (path === '/admin/ad-links' && method === 'POST' && body) {
      const failed = failing('create');
      if (failed) return failed;
      const target = resolve(body.target);
      if ('error' in target) return target.error;
      const parsed = parse(body);
      if ('error' in parsed) return parsed.error;
      const utm = utmOf(body, parsed.campaign);
      const locale = body.locale ?? 'uz';
      const unique = [target.key, locale, utm.source, utm.medium, utm.campaign, utm.content ?? ''].join('|');
      let link = state.links.find((item) => item.key === unique);
      const created = !link;
      if (!link) {
        link = {
          id: nextId++,
          key: unique,
          url: urlOf(locale, target.path, utm),
          target: {
            type: body.target.type,
            typeLabel: TYPE_LABEL[body.target.type],
            name: target.name,
            path: target.path,
            exists: true,
          },
          locale,
          utm,
          createdAt: new Date().toISOString(),
        };
        state.links.unshift(link);
      }
      const { key: _key, ...view } = link;
      return json(200, { ...view, created, readiness: readiness(target) });
    }

    if (path === '/admin/ad-links' && method === 'GET') {
      const failed = failing('list');
      if (failed) return failed;
      const period = url.searchParams.get('period') ?? '7d';
      // API `periodRange`: bugun (Toshkent) ham ichida
      const to = tashkentDay(new Date());
      const from = addDays(to, period === 'today' ? 0 : period === '30d' ? -29 : -6);
      const items = state.links.map(({ key, ...view }) => {
        const stat = state.stats.get(statKey(key.split('|')[0]!, view.utm)) ?? { clicks: 0, orders: 0, revenue: 0 };
        return { ...view, stats: { ...stat, conversion: percent(stat.orders, stat.clicks) } };
      });
      const totals = items.reduce(
        (sum, item) => ({
          clicks: sum.clicks + item.stats.clicks,
          orders: sum.orders + item.stats.orders,
          revenue: sum.revenue + item.stats.revenue,
        }),
        { clicks: 0, orders: 0, revenue: 0 },
      );
      return json(200, {
        period: { key: period, from, to },
        items,
        totals: { ...totals, conversion: percent(totals.orders, totals.clicks) },
      });
    }

    const deleteMatch = /^\/admin\/ad-links\/(\d+)$/.exec(path);
    if (deleteMatch && method === 'DELETE') {
      const failed = failing('delete');
      if (failed) return failed;
      const index = state.links.findIndex((item) => item.id === Number(deleteMatch[1]));
      if (index < 0) return apiError(404, 'NOT_FOUND', 'Havola topilmadi');
      state.links.splice(index, 1);
      return new Response(null, { status: 204 });
    }
    return base(input, init);
  });

  vi.stubGlobal('fetch', fetchMock);
  return state;
}

/** Saytdagi kirish (`POST /track/visit`) — havolaning natijasiga +1 bosish */
export function recordVisit(state: FakeAdLinksState, linkId: number, count = 1) {
  const link = state.links.find((item) => item.id === linkId)!;
  const key = [link.key.split('|')[0], link.utm.source, link.utm.medium, link.utm.campaign].join('|');
  const stat = state.stats.get(key) ?? { clicks: 0, orders: 0, revenue: 0 };
  state.stats.set(key, { ...stat, clicks: stat.clicks + count });
}

/** Shu havola bilan buyurtma (`POST /orders` utm + landingPath) */
export function recordOrder(state: FakeAdLinksState, linkId: number, total: number) {
  const link = state.links.find((item) => item.id === linkId)!;
  const key = [link.key.split('|')[0], link.utm.source, link.utm.medium, link.utm.campaign].join('|');
  const stat = state.stats.get(key) ?? { clicks: 0, orders: 0, revenue: 0 };
  state.stats.set(key, { ...stat, orders: stat.orders + 1, revenue: stat.revenue + total });
}
