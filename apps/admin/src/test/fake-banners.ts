import { vi } from 'vitest';
import type {
  Announcement,
  Banner,
  BannerImage,
  BannerTargetType,
  BannerWarning,
  HomeBlock,
  HomeBlockType,
} from '@/api/banners';
import { isSafeLink } from '@/sections/banners/link';
import { bannerStateOf, tashkentToMs } from '@/sections/banners/time';
import { BANNER_STATE_LABELS } from '@/api/banners';

/**
 * Bannerlar bo'limining soxta API'si (apps/api/src/content qoidalari bilan): `/admin/banners*`, `/admin/home-blocks`,
 * `/admin/settings/announcement`, `/admin/media` (rasm yuklash), manzil ro'yxatlari (`/admin/promotions`,
 * `/admin/categories`, `/admin/products`). `installFakeApi` dan keyin o'rnatiladi.
 * `siteHome(state, lang)` / `siteAnnouncement(state, lang)` — sayt shu holatda nima olishini hisoblaydi
 * (`GET /site/home`, `GET /site/config` qoidalari).
 */

export interface FakeMedia {
  id: number;
  url: string;
  width: number;
  height: number;
  mimeType: string;
}

export interface FakeBannerRow {
  id: number;
  titleUz: string;
  titleRu: string | null;
  buttonTextUz: string | null;
  buttonTextRu: string | null;
  targetType: BannerTargetType;
  promotionId: number | null;
  categoryId: number | null;
  productId: number | null;
  url: string | null;
  desktopImageId: number;
  mobileImageId: number | null;
  backgroundColor: string | null;
  position: number;
  isActive: boolean;
  /** Toshkent vaqti */
  startsAt: string | null;
  endsAt: string | null;
}

export interface FakeBannersState {
  rows: FakeBannerRow[];
  blocks: { type: HomeBlockType; isVisible: boolean; titleUz: string | null; titleRu: string | null }[];
  announcement: Announcement;
  media: FakeMedia[];
  promotions: { id: number; nameUz: string; status: 'ACTIVE' | 'SCHEDULED' | 'ENDED' | 'DISABLED' }[];
  categories: { id: number; slug: string; nameUz: string; isVisible: boolean; parentId: number | null }[];
  products: { id: number; slug: string; nameUz: string; sku: string; status: 'PUBLISHED' | 'DRAFT' | 'HIDDEN' }[];
  /** `METHOD /path {tana}` */
  calls: string[];
  /** Keyingi yuklanadigan rasm o'lchami (API tozalagandan keyingi) */
  nextUpload: { width: number; height: number };
  /** Keyingi mos so'rovga shu javob (bir marta) */
  failNext: { match: (method: string, path: string) => boolean; response: () => Response } | null;
  /** Keyingi mos so'rov `wait` tugaguncha javobsiz turadi (bir marta) — navbat va poyga holatlari uchun */
  hold: { match: (method: string, path: string) => boolean; wait: Promise<void> } | null;
}

const BLOCK_LABELS: Record<HomeBlockType, string> = {
  BANNERS: 'Slayder (bannerlar)',
  PROMOTIONS: 'Aksiyalar',
  CATEGORIES: 'Kategoriyalar',
  NEW_PRODUCTS: 'Yangi mahsulotlar',
  HIT_PRODUCTS: 'Xit mahsulotlar',
};
const STATUS_LABELS = { ACTIVE: 'Faol', SCHEDULED: 'Rejalashtirilgan', ENDED: 'Tugagan', DISABLED: 'Oʻchirilgan' };
const LINK_MESSAGE =
  'Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)';

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const apiError = (
  status: number,
  code: string,
  message: string,
  fields?: { field: string; message: string }[],
) =>
  json(status, {
    statusCode: status,
    code,
    message,
    path: '/',
    requestId: 'test',
    timestamp: '',
    ...(fields ? { fields } : {}),
  });

const invalid = (fields: { field: string; message: string }[]) =>
  apiError(400, 'VALIDATION_ERROR', 'Maʼlumotlar notoʻgʻri toʻldirilgan', fields);

export const media = (id: number, width = 1440, height = 560): FakeMedia => ({
  id,
  url: `http://media.test/${id}.jpg`,
  width,
  height,
  mimeType: 'image/jpeg',
});

export function makeRow(id: number, patch: Partial<FakeBannerRow> = {}): FakeBannerRow {
  return {
    id,
    titleUz: `Banner ${id}`,
    titleRu: `Баннер ${id}`,
    buttonTextUz: 'Koʻrish',
    buttonTextRu: 'Смотреть',
    targetType: 'PROMOTION',
    promotionId: 1,
    categoryId: null,
    productId: null,
    url: null,
    desktopImageId: 100 + id,
    mobileImageId: 200 + id,
    backgroundColor: '#1F3A2E',
    position: id,
    isActive: true,
    startsAt: null,
    endsAt: null,
    ...patch,
  };
}

/** Maketdagi (AdminBanners) 3 ta banner: faol, rejalashtirilgan, o'chirilgan */
export function designRows(): FakeBannerRow[] {
  return [
    makeRow(1, {
      titleUz: 'Tanlangan mahsulotlarga −30% gacha',
      titleRu: 'Скидки до −30% на избранные товары',
      buttonTextUz: 'Aksiyani koʻrish',
      buttonTextRu: 'Смотреть акцию',
      promotionId: 1,
      position: 0,
      startsAt: '2026-11-01T00:00',
      endsAt: '2099-11-30T23:59',
    }),
    makeRow(2, {
      titleUz: 'Qora juma: −25%',
      titleRu: 'Чёрная пятница: −25%',
      promotionId: 2,
      backgroundColor: '#16181D',
      position: 1,
      startsAt: '2099-11-27T00:00',
      endsAt: '2099-11-30T23:59',
    }),
    makeRow(3, {
      titleUz: 'Yangi kolleksiya',
      titleRu: null,
      buttonTextUz: 'Katalog',
      buttonTextRu: null,
      targetType: 'CATEGORY',
      promotionId: null,
      categoryId: 1,
      backgroundColor: '#EDE7DF',
      position: 2,
      isActive: false,
    }),
  ];
}

export function installFakeBanners(
  initial: Partial<Omit<FakeBannersState, 'calls' | 'failNext' | 'hold'>> = {},
): FakeBannersState {
  const rows = initial.rows ?? designRows();
  const state: FakeBannersState = {
    rows,
    blocks: initial.blocks ?? [
      { type: 'BANNERS', isVisible: true, titleUz: null, titleRu: null },
      { type: 'PROMOTIONS', isVisible: true, titleUz: null, titleRu: null },
      { type: 'CATEGORIES', isVisible: true, titleUz: null, titleRu: null },
      { type: 'NEW_PRODUCTS', isVisible: true, titleUz: null, titleRu: null },
      { type: 'HIT_PRODUCTS', isVisible: true, titleUz: null, titleRu: null },
    ],
    announcement: initial.announcement ?? {
      enabled: true,
      textUz: 'Kuzgi aksiya: −20%',
      textRu: 'Осенняя акция: −20%',
      path: '/promotions',
    },
    media:
      initial.media ??
      rows.flatMap((row) => [
        media(row.desktopImageId),
        ...(row.mobileImageId ? [media(row.mobileImageId, 750, 560)] : []),
      ]),
    promotions: initial.promotions ?? [
      { id: 1, nameUz: 'Kuzgi aksiya', status: 'ACTIVE' },
      { id: 2, nameUz: 'Qora juma', status: 'SCHEDULED' },
      { id: 3, nameUz: 'Yozgi aksiya', status: 'ENDED' },
    ],
    categories: initial.categories ?? [
      { id: 1, slug: 'kiyim', nameUz: 'Kiyim', isVisible: true, parentId: null },
      { id: 6, slug: 'futbolkalar', nameUz: 'Futbolkalar', isVisible: true, parentId: 1 },
      { id: 2, slug: 'poyabzal', nameUz: 'Poyabzal', isVisible: false, parentId: null },
    ],
    products: initial.products ?? [
      { id: 42, slug: 'futbolka-oq', nameUz: 'Futbolka oq', sku: 'NF-1042', status: 'PUBLISHED' },
      { id: 43, slug: 'kurtka', nameUz: 'Kurtka qishki', sku: 'NF-1043', status: 'DRAFT' },
    ],
    nextUpload: initial.nextUpload ?? { width: 1440, height: 560 },
    calls: [],
    failNext: null,
    hold: null,
  };

  const findMedia = (id: number | null) => (id ? (state.media.find((item) => item.id === id) ?? null) : null);
  const image = (id: number | null): BannerImage | null => {
    const item = findMedia(id);
    return item
      ? {
          mediaId: item.id,
          url: item.url,
          thumbnailUrl: item.url,
          width: item.width,
          height: item.height,
          status: 'READY',
        }
      : null;
  };

  const pathOf = (row: FakeBannerRow) => bannerPathOf(state, row);

  const targetName = (row: FakeBannerRow) =>
    row.targetType === 'PROMOTION'
      ? (state.promotions.find((item) => item.id === row.promotionId)?.nameUz ?? null)
      : row.targetType === 'CATEGORY'
        ? (state.categories.find((item) => item.id === row.categoryId)?.nameUz ?? null)
        : row.targetType === 'PRODUCT'
          ? (state.products.find((item) => item.id === row.productId)?.nameUz ?? null)
          : row.url;

  const view = (row: FakeBannerRow): Banner => {
    const desktop = image(row.desktopImageId)!;
    const mobile = image(row.mobileImageId);
    const warnings: BannerWarning[] = [];
    if (desktop.width! < 1440 || desktop.height! < 560) {
      warnings.push({
        code: 'DESKTOP_IMAGE_SMALL',
        message: 'Desktop rasm 1440×560 dan kichik — katta ekranda xira koʻrinishi mumkin',
      });
    }
    if (!mobile)
      warnings.push({ code: 'NO_MOBILE_IMAGE', message: 'Mobil rasm yoʻq — telefonda desktop rasm kesilib koʻrinadi' });
    if (!row.titleRu)
      warnings.push({ code: 'RU_MISSING', message: 'Ruscha sarlavha yoʻq — rus tilidagi saytda oʻzbekcha chiqadi' });
    if (!pathOf(row))
      warnings.push({
        code: 'TARGET_MISSING',
        message: 'Banner hech qayerga olib bormaydi (manzil oʻchirilgan yoki saytda yoʻq)',
      });
    const dead = deadCategoryTargetOf(state, row);
    if (dead === 'HIDDEN') {
      warnings.push({
        code: 'TARGET_HIDDEN',
        message: 'Kategoriya saytda yashirin — banner saytda chiqmaydi. Kategoriya koʻrsatilsa, banner qaytadi',
      });
    }
    if (dead === 'MISSING' && row.targetType === 'URL') {
      warnings.push({ code: 'TARGET_MISSING', message: 'Havoladagi kategoriya topilmadi — banner saytda chiqmaydi' });
    }
    const bannerState = bannerStateOf({ isActive: row.isActive, startsAt: row.startsAt, endsAt: row.endsAt });
    return {
      ...row,
      target: { type: row.targetType, name: targetName(row), path: pathOf(row) },
      desktopImage: desktop,
      mobileImage: mobile,
      startsAt: row.startsAt ? new Date(tashkentToMs(row.startsAt)).toISOString() : null,
      endsAt: row.endsAt ? new Date(tashkentToMs(row.endsAt)).toISOString() : null,
      startsAtLocal: row.startsAt,
      endsAtLocal: row.endsAt,
      state: bannerState,
      stateLabel: BANNER_STATE_LABELS[bannerState],
      warnings,
      updatedAt: '2026-12-08T10:00:00.000Z',
    } as Banner;
  };

  const sorted = () => [...state.rows].sort((a, b) => a.position - b.position || a.id - b.id);
  const list = () => ({ items: sorted().map(view) });

  const nullableText = (value: unknown) => (typeof value === 'string' ? value.trim() || null : null);

  /** API `validated()`: manzil, rasmlar, muddat */
  function validate(body: Record<string, unknown>, merged: FakeBannerRow): { field: string; message: string }[] {
    const errors: { field: string; message: string }[] = [];
    if (typeof body.url === 'string' && !isSafeLink(body.url.trim()))
      errors.push({ field: 'url', message: LINK_MESSAGE });
    if (!merged.titleUz) errors.push({ field: 'titleUz', message: 'Sarlavhani kiriting' });
    if (merged.targetType === 'URL') {
      if (!merged.url) errors.push({ field: 'url', message: 'Havolani kiriting' });
    } else {
      const field = { PROMOTION: 'promotionId', CATEGORY: 'categoryId', PRODUCT: 'productId' }[merged.targetType] as
        'promotionId' | 'categoryId' | 'productId';
      const id = merged[field];
      const exists =
        field === 'promotionId'
          ? state.promotions.some((item) => item.id === id)
          : field === 'categoryId'
            ? state.categories.some((item) => item.id === id)
            : state.products.some((item) => item.id === id);
      if (!id) errors.push({ field, message: 'Qayerga olib borishini tanlang' });
      else if (!exists) errors.push({ field, message: 'Topilmadi' });
    }
    if (!merged.desktopImageId) errors.push({ field: 'desktopImageId', message: 'Desktop rasmni yuklang' });
    else if (!findMedia(merged.desktopImageId)) errors.push({ field: 'desktopImageId', message: 'Rasm topilmadi' });
    if (merged.mobileImageId && !findMedia(merged.mobileImageId))
      errors.push({ field: 'mobileImageId', message: 'Rasm topilmadi' });
    if (merged.backgroundColor && !/^#[0-9A-F]{6}$/i.test(merged.backgroundColor)) {
      errors.push({ field: 'backgroundColor', message: 'Rang #RRGGBB koʻrinishida, masalan #1F3A2E' });
    }
    if (merged.startsAt && merged.endsAt && tashkentToMs(merged.endsAt) <= tashkentToMs(merged.startsAt)) {
      errors.push({ field: 'endsAt', message: 'Tugash vaqti boshlanishdan keyin boʻlishi kerak' });
    }
    return errors;
  }

  function applyBody(row: FakeBannerRow, body: Record<string, unknown>): FakeBannerRow {
    const next = { ...row };
    const text = ['titleRu', 'buttonTextUz', 'buttonTextRu'] as const;
    if (typeof body.titleUz === 'string') next.titleUz = body.titleUz.trim();
    for (const key of text) if (key in body) next[key] = nullableText(body[key]);
    if ('targetType' in body) next.targetType = body.targetType as BannerTargetType;
    for (const key of ['promotionId', 'categoryId', 'productId', 'mobileImageId'] as const) {
      if (key in body) next[key] = (body[key] as number | null) ?? null;
    }
    if ('url' in body) next.url = nullableText(body.url);
    if ('desktopImageId' in body) next.desktopImageId = body.desktopImageId as number;
    if ('backgroundColor' in body)
      next.backgroundColor = (body.backgroundColor as string | null)?.toUpperCase() ?? null;
    if ('isActive' in body) next.isActive = body.isActive as boolean;
    if ('startsAt' in body) next.startsAt = (body.startsAt as string | null) ?? null;
    if ('endsAt' in body) next.endsAt = (body.endsAt as string | null) ?? null;
    // Tanlangan turdagi manzildan boshqasi tozalanadi
    const keep = { PROMOTION: 'promotionId', CATEGORY: 'categoryId', PRODUCT: 'productId', URL: 'url' }[
      next.targetType
    ];
    for (const key of ['promotionId', 'categoryId', 'productId', 'url'] as const) if (key !== keep) next[key] = null;
    return next;
  }

  const previous = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const path = url.pathname;
    const handled =
      path.startsWith('/admin/banners') ||
      path === '/admin/home-blocks' ||
      path === '/admin/settings/announcement' ||
      path === '/admin/media' ||
      (method === 'GET' && ['/admin/promotions', '/admin/categories', '/admin/products'].includes(path));
    if (!handled) return previous(input, init);

    const bodyText = typeof init.body === 'string' ? init.body : init.body instanceof FormData ? '[FormData]' : '';
    state.calls.push(`${method} ${path}${url.search}${bodyText ? ` ${bodyText}` : ''}`);
    if (state.hold?.match(method, path)) {
      const { wait } = state.hold;
      state.hold = null;
      await wait;
    }
    if (state.failNext?.match(method, path)) {
      const { response } = state.failNext;
      state.failNext = null;
      return response();
    }
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};

    // --- bannerlar ---
    if (path === '/admin/banners' && method === 'GET') return json(200, list());
    if (path === '/admin/banners' && method === 'POST') {
      const id = Math.max(0, ...state.rows.map((row) => row.id)) + 1;
      const blank = makeRow(id, {
        titleUz: '',
        titleRu: null,
        buttonTextUz: null,
        buttonTextRu: null,
        promotionId: null,
        desktopImageId: 0,
        mobileImageId: null,
        backgroundColor: null,
        position: Math.max(-1, ...state.rows.map((row) => row.position)) + 1,
      });
      const row = applyBody(blank, body);
      const errors = validate(body, row);
      if (errors.length) return invalid(errors);
      state.rows.push(row);
      return json(201, view(row));
    }
    if (path === '/admin/banners/order' && method === 'PUT') {
      const ids = (body.ids as number[]) ?? [];
      const existing = state.rows.map((row) => row.id).sort((a, b) => a - b);
      const sent = [...new Set(ids)].sort((a, b) => a - b);
      if (sent.length !== ids.length || sent.join() !== existing.join()) {
        return invalid([
          { field: 'ids', message: `Hamma bannerlar bir martadan boʻlishi kerak (${existing.length} ta)` },
        ]);
      }
      ids.forEach((id, position) => {
        state.rows.find((row) => row.id === id)!.position = position;
      });
      return json(200, list());
    }
    const match = /^\/admin\/banners\/(\d+)$/.exec(path);
    if (match) {
      const id = Number(match[1]);
      const row = state.rows.find((item) => item.id === id);
      if (!row) return apiError(404, 'NOT_FOUND', 'Banner topilmadi');
      if (method === 'GET') return json(200, view(row));
      if (method === 'DELETE') {
        state.rows = state.rows.filter((item) => item.id !== id);
        return new Response(null, { status: 204 });
      }
      if (method === 'PATCH') {
        if (!Object.keys(body).length) return invalid([{ field: '', message: 'Kamida bitta maydonni oʻzgartiring' }]);
        const next = applyBody(row, body);
        const errors = validate(body, next);
        if (errors.length) return invalid(errors);
        Object.assign(row, next);
        return json(200, view(row));
      }
    }

    // --- rasm ---
    if (path === '/admin/media' && method === 'POST') {
      const file = (init.body as FormData).get('files') as File;
      const id = Math.max(900, ...state.media.map((item) => item.id)) + 1;
      const item = {
        ...media(id, state.nextUpload.width, state.nextUpload.height),
        url: `http://media.test/${file.name}`,
      };
      state.media.push(item);
      return json(201, [
        { id, url: item.url, width: item.width, height: item.height, status: 'PENDING', originalName: file.name },
      ]);
    }

    // --- bloklar ---
    if (path === '/admin/home-blocks') {
      if (method === 'PUT') {
        const blocks = body.blocks as FakeBannersState['blocks'];
        if (!Array.isArray(blocks) || blocks.length !== 5 || new Set(blocks.map((block) => block.type)).size !== 5) {
          return invalid([{ field: 'blocks', message: 'Hamma 5 ta blok boʻlishi kerak' }]);
        }
        state.blocks = blocks.map((block) => ({
          type: block.type,
          isVisible: block.isVisible,
          titleUz: nullableText(block.titleUz),
          titleRu: nullableText(block.titleRu),
        }));
      }
      return json(200, {
        items: state.blocks.map((block): HomeBlock => ({ ...block, label: BLOCK_LABELS[block.type] })),
      });
    }

    // --- e'lon satri ---
    if (path === '/admin/settings/announcement') {
      if (method === 'PATCH') {
        const errors: { field: string; message: string }[] = [];
        if ('textUz' in body && (typeof body.textUz !== 'string' || !body.textUz.trim())) {
          errors.push({ field: 'textUz', message: 'Eʼlon matnini kiriting' });
        }
        if (typeof body.path === 'string' && !isSafeLink(body.path.trim()))
          errors.push({ field: 'path', message: LINK_MESSAGE });
        if (errors.length) return invalid(errors);
        if (!Object.keys(body).length) return apiError(400, 'NOTHING_TO_UPDATE', 'Kamida bitta maydonni oʻzgartiring');
        state.announcement = {
          ...state.announcement,
          ...('enabled' in body ? { enabled: body.enabled as boolean } : {}),
          ...('textUz' in body ? { textUz: (body.textUz as string).trim() } : {}),
          ...('textRu' in body ? { textRu: nullableText(body.textRu) } : {}),
          ...('path' in body ? { path: nullableText(body.path) } : {}),
        };
      }
      return json(200, state.announcement);
    }

    // --- manzillar ---
    if (path === '/admin/promotions') {
      return json(200, {
        items: state.promotions.map((item) => ({ ...item, statusLabel: STATUS_LABELS[item.status] })),
        statusCounts: { all: state.promotions.length, SCHEDULED: 0, ACTIVE: 0, ENDED: 0, DISABLED: 0 },
      });
    }
    if (path === '/admin/categories') {
      const parents = state.categories.filter((item) => item.parentId === null);
      return json(200, {
        items: parents.map((parent) => ({
          ...parent,
          children: state.categories
            .filter((item) => item.parentId === parent.id)
            .map((child) => ({ ...child, children: [] })),
        })),
      });
    }
    if (path === '/admin/products') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const items = state.products.filter(
        (item) => !q || item.nameUz.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q),
      );
      return json(200, { items, total: items.length, page: 1, pageSize: 20 });
    }
    return apiError(404, 'NOT_FOUND', 'Topilmadi');
  });
  return state;
}

/**
 * API `bannerPath()` qoidasi: mahsulot faqat sotuvda (PUBLISHED) bo'lsa, aksiya va bo'lim mavjud bo'lsa — yo'l;
 * aks holda null (saytda banner hech qayerga olib bormaydi, tugma chiqmaydi).
 */
function bannerPathOf(state: FakeBannersState, row: FakeBannerRow): string | null {
  switch (row.targetType) {
    case 'PROMOTION':
      return state.promotions.some((item) => item.id === row.promotionId)
        ? `/promotions?promotion=${row.promotionId}`
        : null;
    case 'CATEGORY': {
      const category = state.categories.find((item) => item.id === row.categoryId);
      return category ? `/catalog/${category.slug}` : null;
    }
    case 'PRODUCT': {
      const product = state.products.find((item) => item.id === row.productId);
      return product?.status === 'PUBLISHED' ? `/product/${product.slug}` : null;
    }
    case 'URL':
      return row.url;
  }
}

/**
 * Yashirin (otasi bilan ham) yoki yo'q kategoriyaga olib boradigan banner (API `deadCategoryTarget`, a3-rv-R2):
 * «Kategoriya» va «Boshqa havola» `/catalog/<havola>` (tilli, filtrli ham)
 */
function deadCategoryTargetOf(state: FakeBannersState, row: FakeBannerRow): 'HIDDEN' | 'MISSING' | null {
  const slug =
    row.targetType === 'URL'
      ? /^(?:\/(?:uz|ru))?\/catalog\/([^/?#]+)\/?(?:[?#]|$)/i.exec(row.url ?? '')?.[1]
      : undefined;
  if (row.targetType !== 'CATEGORY' && slug === undefined) return null;
  const category = state.categories.find((item) =>
    row.targetType === 'CATEGORY' ? item.id === row.categoryId : item.slug === slug?.toLowerCase(),
  );
  if (!category) return 'MISSING';
  const parent = state.categories.find((item) => item.id === category.parentId);
  return category.isVisible && (parent?.isVisible ?? true) ? null : 'HIDDEN';
}

/** Sayt `GET /site/home?lang=` — ko'rinadigan bloklar va hozir faol bannerlar (API `visible()` qoidasi) */
export function siteHome(state: FakeBannersState, lang: 'uz' | 'ru', now = Date.now()) {
  const localized = (uz: string, ru: string | null) => (lang === 'ru' && ru ? ru : uz);
  const blocks = state.blocks
    .filter((block) => block.isVisible)
    .map((block) => ({ type: block.type, title: block.titleUz ? localized(block.titleUz, block.titleRu) : null }));
  const banners = [...state.rows]
    .sort((a, b) => a.position - b.position || a.id - b.id)
    .filter(
      (row) =>
        bannerStateOf({ isActive: row.isActive, startsAt: row.startsAt, endsAt: row.endsAt }, now) === 'ACTIVE' &&
        deadCategoryTargetOf(state, row) === null,
    )
    .map((row) => {
      const path = bannerPathOf(state, row);
      return {
        id: row.id,
        title: localized(row.titleUz, row.titleRu),
        // API matnni yo'lsiz ham beradi — sayt tugmani faqat `path` bo'lsa chiqaradi
        buttonText: row.buttonTextUz === null ? null : localized(row.buttonTextUz, row.buttonTextRu),
        backgroundColor: row.backgroundColor,
        path,
        desktopImageId: row.desktopImageId,
        mobileImageId: row.mobileImageId,
      };
    });
  return { blocks, banners };
}

/** Sayt `GET /site/config` → `announcement` (o'chirilgan yoki matnsiz — null) */
export function siteAnnouncement(state: FakeBannersState, lang: 'uz' | 'ru') {
  const { enabled, textUz, textRu, path } = state.announcement;
  if (!enabled || !textUz) return null;
  return { text: lang === 'ru' && textRu ? textRu : textUz, path };
}
