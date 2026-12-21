import { vi } from 'vitest';
import type { AdminCategory, CategoryBanner } from '@/api/categories';
import { slugify } from '@/sections/categories/slug';
import type { FakeApiState } from './fake-api';

/** Soxta API'dagi kategoriya: o'zidagi mahsulotlar (`own`) bilan — daraxtdagi sonlar shundan hisoblanadi */
export interface FakeCategory {
  id: number;
  parentId: number | null;
  slug: string;
  nameUz: string;
  nameRu: string | null;
  position: number;
  isVisible: boolean;
  showOnHome: boolean;
  icon: { id: number; url: string } | null;
  oldSlugs: string[];
  /** Qidiruv va Google matnlari (bo'sh — `null`) */
  searchKeywords: string | null;
  seoTitleUz: string | null;
  seoTitleRu: string | null;
  seoDescriptionUz: string | null;
  seoDescriptionRu: string | null;
  /** Shu kategoriyaga olib boradigan bannerlar — bor bo'lsa o'chirilmaydi (409 `CATEGORY_HAS_BANNERS`) */
  banners: CategoryBanner[];
  own: { all: number; published: number };
}

export interface FakeCategoriesState {
  rows: FakeCategory[];
  /** `METHOD /path?query {body}` */
  calls: string[];
  /** Qaysi mahsulotlar qayerga ko'chdi (o'chirishda) */
  moved: { from: number; to: number; count: number }[];
  uploads: string[];
  /** Keyingi mos so'rovga shu javob (`times` marta, standart — bir marta) */
  failNext: { match: (method: string, path: string) => boolean; response: () => Response; times?: number } | null;
  /**
   * Keyingi mos so'rov javobi (shu paytdagi holat bilan hisoblanadi) `release()` gacha ushlab turiladi —
   * «eski javob keyin keldi» holatlari uchun. {@link holdNext} bilan.
   */
  hold: { match: (method: string, path: string) => boolean; released: Promise<void> } | null;
}

/** Keyingi mos so'rovni ushlab turish; qaytgan funksiya — javobni yuborish */
export function holdNext(state: FakeCategoriesState, match: (method: string, path: string) => boolean): () => void {
  let release!: () => void;
  state.hold = { match, released: new Promise<void>((resolve) => (release = resolve)) };
  return release;
}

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
  details?: object,
) =>
  json(status, {
    statusCode: status,
    code,
    message,
    path: '/',
    requestId: 'test',
    timestamp: '',
    ...(fields ? { fields } : {}),
    ...(details ? { details } : {}),
  });

/** Qidiruv va Google matnlari: API kabi — bo'shliqlar olinadi, bo'sh — `null` */
const TEXT_FIELDS = ['searchKeywords', 'seoTitleUz', 'seoTitleRu', 'seoDescriptionUz', 'seoDescriptionRu'] as const;
const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() || null : null);

type Seed = [
  id: number,
  parentId: number | null,
  nameUz: string,
  nameRu: string | null,
  own: number,
  extra?: Partial<FakeCategory>,
];

/** Maketdagi (AdminCategories) daraxt: 5 ta asosiy, 10 ta ichki */
export const SEED: Seed[] = [
  [1, null, 'Kiyim', 'Одежда', 0],
  [6, 1, 'Futbolkalar', 'Футболки', 8],
  [7, 1, 'Shimlar', 'Брюки', 6],
  [8, 1, 'Sviterlar', 'Свитеры', 5],
  [9, 1, 'Kurtkalar', 'Куртки', 4],
  [10, 1, 'Koʻylaklar', 'Рубашки', 3],
  [11, 1, 'Hudilar', 'Худи', 2, { isVisible: false }],
  [2, null, 'Poyabzal', 'Обувь', 0],
  [12, 2, 'Krossovkalar', 'Кроссовки', 4],
  [13, 2, 'Tuflilar', 'Туфли', 2],
  [3, null, 'Sumkalar', 'Сумки', 5, { icon: { id: 501, url: 'http://media.test/sumka.png' } }],
  [4, null, 'Aksessuarlar', 'Аксессуары', 0],
  [14, 4, 'Soatlar', 'Часы', 3],
  [15, 4, 'Sharflar', 'Шарфы', 3],
  [5, null, 'Uy uchun', 'Для дома', 0],
];

export function makeCategories(seed: Seed[] = SEED): FakeCategory[] {
  const positions = new Map<number | null, number>();
  return seed.map(([id, parentId, nameUz, nameRu, own, extra = {}]) => {
    const position = positions.get(parentId) ?? 0;
    positions.set(parentId, position + 1);
    return {
      id,
      parentId,
      slug: slugify(nameUz),
      nameUz,
      nameRu,
      position,
      isVisible: true,
      showOnHome: true,
      icon: null,
      oldSlugs: [],
      searchKeywords: null,
      seoTitleUz: null,
      seoTitleRu: null,
      seoDescriptionUz: null,
      seoDescriptionRu: null,
      banners: [],
      own: { all: own, published: own },
      ...extra,
    };
  });
}

/** API javobi (`GET /admin/categories`) — categories.service.ts `adminTree` bilan bir xil */
export function treeOf(rows: FakeCategory[]): {
  items: AdminCategory[];
  totals: { parents: number; children: number };
} {
  const ordered = [...rows].sort((a, b) => a.position - b.position || a.id - b.id);
  const node = (row: FakeCategory, children: FakeCategory[] = []): AdminCategory => {
    const childNodes = children.map((child) => node(child));
    const { own, ...rest } = row;
    return {
      ...rest,
      productCount: own.all + childNodes.reduce((sum, child) => sum + child.productCount, 0),
      publishedCount: own.published + childNodes.reduce((sum, child) => sum + child.publishedCount, 0),
      children: childNodes,
    };
  };
  const roots = ordered.filter((row) => row.parentId === null);
  return {
    items: roots.map((root) =>
      node(
        root,
        ordered.filter((row) => row.parentId === root.id),
      ),
    ),
    totals: { parents: roots.length, children: rows.length - roots.length },
  };
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const validation = (field: string, message: string) =>
  apiError(400, 'VALIDATION_ERROR', 'Maʼlumotlar notoʻgʻri toʻldirilgan', [{ field, message }]);
const slugTaken = () =>
  apiError(409, 'SLUG_TAKEN', 'Bu havola band', [{ field: 'slug', message: 'Bu havola boshqa kategoriyada bor' }]);

/**
 * `/admin/categories*` va `/admin/media` ning soxta nusxasi (apps/api categories.service.ts qoidalari):
 * band havola, 2 daraja, tartib, o'chirishda bolalar, bannerlar va mahsulotlar. `installFakeApi` dan keyin o'rnatiladi.
 */
export function installFakeCategories(api: FakeApiState, rows: FakeCategory[] = makeCategories()): FakeCategoriesState {
  const state: FakeCategoriesState = { rows, calls: [], moved: [], uploads: [], failNext: null, hold: null };
  const base = globalThis.fetch;
  let nextId = Math.max(100, ...rows.map((row) => row.id)) + 1;
  let nextMedia = 900;

  const byId = (id: number) => state.rows.find((row) => row.id === id);
  const taken = (slug: string, self?: number) =>
    state.rows.some((row) => row.id !== self && (row.slug === slug || row.oldSlugs.includes(slug)));
  const nextPosition = (parentId: number | null) =>
    Math.max(-1, ...state.rows.filter((row) => row.parentId === parentId).map((row) => row.position)) + 1;
  const parentProblem = (parentId: number) => {
    const parent = byId(parentId);
    if (!parent) return validation('parentId', 'Ota kategoriya topilmadi');
    if (parent.parentId !== null) {
      return apiError(400, 'INVALID_PARENT', 'Kategoriya faqat 2 darajali: ichki kategoriyaga bola qoʻshib boʻlmaydi', [
        { field: 'parentId', message: 'Faqat asosiy kategoriya ota boʻla oladi' },
      ]);
    }
    return null;
  };
  const view = (row: FakeCategory) => treeOf([row]).items[0] ?? { ...row, children: [] };

  const handle = (url: URL, method: string, body: Record<string, unknown> | undefined): Response => {
    const path = url.pathname;
    if (path === '/admin/media' && method === 'POST') {
      const id = nextMedia++;
      return json(201, [{ id, url: `http://media.test/${id}.png`, mimeType: 'image/png', status: 'PENDING' }]);
    }
    if (path === '/admin/categories' && method === 'GET') return json(200, treeOf(state.rows));

    if (api.me && typeof api.me === 'object' && api.me.role !== 'ADMIN') {
      return apiError(403, 'FORBIDDEN', 'Bu boʻlim uchun ruxsat yoʻq');
    }

    if (path === '/admin/categories' && method === 'POST') {
      const input = body ?? {};
      const nameUz = String(input.nameUz ?? '').trim();
      if (!nameUz) return validation('nameUz', 'Nomini kiriting');
      const parentId = (input.parentId as number | null | undefined) ?? null;
      if (parentId !== null) {
        const problem = parentProblem(parentId);
        if (problem) return problem;
      }
      let slug: string;
      if (input.slug !== undefined) {
        slug = String(input.slug).trim().toLowerCase();
        if (!SLUG.test(slug)) return validation('slug', 'Havola: kichik lotin harflari, raqamlar va tire');
        if (taken(slug)) return slugTaken();
      } else {
        const stem = slugify(nameUz) || 'kategoriya';
        slug = stem;
        for (let n = 2; taken(slug); n++) slug = `${stem}-${n}`;
      }
      const iconId = (input.iconId as number | null | undefined) ?? null;
      const row: FakeCategory = {
        id: nextId++,
        parentId,
        slug,
        nameUz,
        nameRu: (input.nameRu as string | null | undefined)?.trim() || null,
        position: nextPosition(parentId),
        isVisible: (input.isVisible as boolean | undefined) ?? true,
        showOnHome: (input.showOnHome as boolean | undefined) ?? true,
        icon: iconId ? { id: iconId, url: `http://media.test/${iconId}.png` } : null,
        oldSlugs: [],
        searchKeywords: textOf(input.searchKeywords),
        seoTitleUz: textOf(input.seoTitleUz),
        seoTitleRu: textOf(input.seoTitleRu),
        seoDescriptionUz: textOf(input.seoDescriptionUz),
        seoDescriptionRu: textOf(input.seoDescriptionRu),
        banners: [],
        own: { all: 0, published: 0 },
      };
      state.rows.push(row);
      return json(201, view(row));
    }

    if (path === '/admin/categories/order' && method === 'PUT') {
      const { parentId, ids } = body as { parentId: number | null; ids: number[] };
      const siblings = state.rows.filter((row) => row.parentId === parentId);
      const expected = new Set(siblings.map((row) => row.id));
      if (ids.length !== expected.size || new Set(ids).size !== ids.length || ids.some((id) => !expected.has(id))) {
        return validation('ids', 'Shu darajadagi hamma kategoriyalar bir martadan koʻrsatilishi kerak');
      }
      ids.forEach((id, position) => (byId(id)!.position = position));
      return json(200, { parentId, ids });
    }

    const match = /^\/admin\/categories\/(\d+)$/.exec(path);
    const row = match ? byId(Number(match[1])) : undefined;
    if (match && !row) return apiError(404, 'NOT_FOUND', 'Kategoriya topilmadi');
    if (row && method === 'PATCH') {
      const input = body ?? {};
      if (input.nameUz !== undefined && !String(input.nameUz).trim()) return validation('nameUz', 'Nomini kiriting');
      if (input.parentId !== undefined && input.parentId !== row.parentId) {
        const parentId = input.parentId as number | null;
        if (parentId !== null) {
          if (parentId === row.id) return validation('parentId', 'Kategoriya oʻziga ota boʻla olmaydi');
          if (state.rows.some((other) => other.parentId === row.id)) {
            return apiError(
              400,
              'CATEGORY_HAS_CHILDREN',
              'Ichida kategoriyasi bor kategoriyani boshqasiga bola qilib boʻlmaydi (faqat 2 daraja)',
              [{ field: 'parentId', message: 'Faqat 2 daraja: avval ichidagi kategoriyalarni koʻchiring' }],
            );
          }
          const problem = parentProblem(parentId);
          if (problem) return problem;
        }
        row.position = nextPosition(parentId);
        row.parentId = parentId;
      }
      if (input.slug !== undefined && input.slug !== row.slug) {
        const slug = String(input.slug);
        if (!SLUG.test(slug)) return validation('slug', 'Havola: kichik lotin harflari, raqamlar va tire');
        if (taken(slug, row.id)) return slugTaken();
        row.oldSlugs = [...row.oldSlugs.filter((old) => old !== slug), row.slug];
        row.slug = slug;
      }
      if (input.nameUz !== undefined) row.nameUz = String(input.nameUz).trim();
      if (input.nameRu !== undefined) row.nameRu = (input.nameRu as string | null)?.trim() || null;
      if (input.isVisible !== undefined) row.isVisible = Boolean(input.isVisible);
      if (input.showOnHome !== undefined) row.showOnHome = Boolean(input.showOnHome);
      for (const field of TEXT_FIELDS) {
        if (input[field] !== undefined) row[field] = textOf(input[field]);
      }
      if (input.iconId !== undefined) {
        const iconId = input.iconId as number | null;
        row.icon = iconId ? { id: iconId, url: `http://media.test/${iconId}.png` } : null;
      }
      return json(200, view(row));
    }
    if (row && method === 'DELETE') {
      const childCount = state.rows.filter((other) => other.parentId === row.id).length;
      if (childCount > 0) {
        return apiError(
          409,
          'CATEGORY_HAS_CHILDREN',
          'Ichida kategoriyalar bor. Avval ularni oʻchiring yoki boshqa otaga koʻchiring',
          undefined,
          {
            childCount,
          },
        );
      }
      if (row.banners.length > 0) {
        return apiError(
          409,
          'CATEGORY_HAS_BANNERS',
          `Bu kategoriyaga ${row.banners.length} ta banner olib boradi: ${row.banners.map((banner) => `«${banner.title}»`).join(', ')}. ` +
            'Avval bannerni boshqa sahifaga yoʻnaltiring yoki oʻchiring',
          undefined,
          { banners: row.banners },
        );
      }
      const moveTo = url.searchParams.get('moveProductsTo');
      if (row.own.all > 0) {
        if (moveTo === null) {
          return apiError(
            409,
            'CATEGORY_NOT_EMPTY',
            `Kategoriyada ${row.own.all} ta mahsulot bor. Oʻchirishdan oldin ularni boshqa kategoriyaga koʻchiring`,
            undefined,
            { productCount: row.own.all },
          );
        }
        const target = byId(Number(moveTo));
        if (!target || target.id === row.id) return validation('moveProductsTo', 'Boshqa kategoriyani tanlang');
        target.own = { all: target.own.all + row.own.all, published: target.own.published + row.own.published };
        state.moved.push({ from: row.id, to: target.id, count: row.own.all });
      }
      state.rows = state.rows.filter((other) => other.id !== row.id);
      return new Response(null, { status: 204 });
    }
    return apiError(404, 'NOT_FOUND', 'Topilmadi');
  };

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const owned = url.pathname.startsWith('/admin/categories') || url.pathname === '/admin/media';
    if (!owned || typeof api.me !== 'object' || api.me === null) return base(input, init);
    if (init.body instanceof FormData) {
      state.uploads.push(...init.body.getAll('files').map((file) => (file as File).name));
    }
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
    state.calls.push(`${method} ${url.pathname}${url.search}${body === undefined ? '' : ` ${JSON.stringify(body)}`}`);
    if (state.failNext?.match(method, url.pathname)) {
      const { response, times = 1 } = state.failNext;
      state.failNext = times > 1 ? { ...state.failNext, times: times - 1 } : null;
      return response();
    }
    const response = handle(url, method, body);
    if (state.hold?.match(method, url.pathname)) {
      const { released } = state.hold;
      state.hold = null;
      await released;
    }
    return response;
  });
  return state;
}
