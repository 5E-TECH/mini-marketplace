import { vi } from 'vitest';
import type { Page, PageListItem, PageStatus, PageWarning } from '@/api/pages';
import { docHasContent, type EditorContent, type EditorDoc } from '@/components/editor';

/**
 * Statik sahifalar bo'limining soxta API'si (apps/api/src/content/pages.service.ts qoidalari bilan):
 * `/admin/pages*`. `installFakeApi` dan keyin o'rnatiladi.
 * `sitePage(state, slug, lang)` / `siteFooter(state, lang)` — sayt shu holatda nima olishini hisoblaydi
 * (`GET /site/pages/:slug`, `GET /site/config` → `footerPages`).
 */

export interface FakePageRow {
  id: number;
  slug: string;
  titleUz: string;
  titleRu: string | null;
  contentUz: EditorContent | null;
  contentRu: EditorContent | null;
  status: PageStatus;
  showInFooter: boolean;
  position: number;
  seoTitleUz: string | null;
  seoTitleRu: string | null;
  seoDescriptionUz: string | null;
  seoDescriptionRu: string | null;
  draft: Record<string, unknown> | null;
  draftSavedAt: string | null;
  version: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FakePagesState {
  rows: FakePageRow[];
  /** Sozlamalar → tillar: rus tili yoqilgan (o'chirilsa `RU_MISSING` chiqmaydi) */
  ruEnabled: boolean;
  /** `METHOD /path {tana}` */
  calls: string[];
  /** Keyingi mos so'rovga shu javob (bir marta) */
  failNext: { match: (method: string, path: string) => boolean; response: () => Response } | null;
  /** Keyingi mos so'rov `wait` tugaguncha javobsiz turadi (bir marta) */
  hold: { match: (method: string, path: string) => boolean; wait: Promise<void> } | null;
}

/** API `SYSTEM_PAGES` */
export const SYSTEM_SLUGS = [
  'biz-haqimizda',
  'yetkazib-berish-va-tolov',
  'aloqa',
  'ommaviy-oferta',
  'maxfiylik-siyosati',
];
const LEGAL = new Set(['ommaviy-oferta', 'maxfiylik-siyosati']);
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const STATUS_LABELS = { DRAFT: 'Qoralama', PUBLISHED: 'Nashr etilgan' } as const;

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
  details?: Record<string, unknown>,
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

const invalid = (fields: { field: string; message: string }[]) =>
  apiError(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri to'ldirilgan", fields);

/** Bazadagi `pages.slug VARCHAR(120)`: zod 200 ni o'tkazadi, Postgres rad etadi (P2000 → maydonsiz 400) */
const SLUG_DB_MAX = 120;
const valueTooLong = () => apiError(400, 'VALIDATION_ERROR', 'Qiymat juda uzun');

const slugTaken = () =>
  apiError(409, 'SLUG_TAKEN', 'Bu manzil band — boshqasini tanlang', [
    { field: 'slug', message: 'Bu manzil boshqa sahifada ishlatilgan' },
  ]);

export const pageDoc = (text: string): EditorDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** API `slugify` (common/slug.ts) — oddiy holatlar uchun */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ʻʼ‘’'`´]/g, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Bir necha daqiqa oldingi vaqt (real soatdan) */
export const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

export function makePage(id: number, patch: Partial<FakePageRow> = {}): FakePageRow {
  const at = minutesAgo(60 * 24 * 3);
  return {
    id,
    slug: `sahifa-${id}`,
    titleUz: `Sahifa ${id}`,
    titleRu: `Страница ${id}`,
    contentUz: pageDoc(`Sahifa ${id} matni`),
    contentRu: pageDoc(`Текст страницы ${id}`),
    status: 'PUBLISHED',
    showInFooter: true,
    position: id,
    seoTitleUz: null,
    seoTitleRu: null,
    seoDescriptionUz: null,
    seoDescriptionRu: null,
    draft: null,
    draftSavedAt: null,
    version: 1,
    publishedAt: at,
    createdAt: at,
    updatedAt: at,
    ...patch,
  };
}

/** Seed (apps/api/src/prisma/seed/data.ts → PAGES): 5 ta doimiy sahifa, ofertaning ruschasi yo'q */
export function seedPages(): FakePageRow[] {
  return [
    makePage(1, {
      slug: 'biz-haqimizda',
      titleUz: 'Biz haqimizda',
      titleRu: 'О нас',
      contentUz: pageDoc('Tarvuz market — sifatli kiyim, poyabzal va uy buyumlari doʻkoni.'),
      contentRu: pageDoc('Tarvuz market — магазин качественной одежды, обуви и товаров для дома.'),
      position: 0,
    }),
    makePage(2, {
      slug: 'yetkazib-berish-va-tolov',
      titleUz: 'Yetkazib berish va toʻlov',
      titleRu: 'Доставка и оплата',
      contentUz: pageDoc('Toshkent boʻylab 1 kunda, viloyatlarga 2–4 kunda yetkazamiz. Toʻlov — qabul qilganda.'),
      contentRu: pageDoc('Доставка по Ташкенту за 1 день, в регионы за 2–4 дня. Оплата при получении.'),
      position: 1,
    }),
    makePage(3, {
      slug: 'aloqa',
      titleUz: 'Aloqa',
      titleRu: 'Контакты',
      contentUz: pageDoc('Telefon: +998 90 123 45 67. Har kuni 9:00–21:00.'),
      contentRu: pageDoc('Телефон: +998 90 123 45 67. Ежедневно 9:00–21:00.'),
      position: 2,
    }),
    makePage(4, {
      slug: 'ommaviy-oferta',
      titleUz: 'Ommaviy oferta',
      titleRu: null,
      contentUz: pageDoc('Ushbu ommaviy oferta doʻkon va xaridor oʻrtasidagi shartlarni belgilaydi.'),
      contentRu: null,
      position: 3,
    }),
    makePage(5, {
      slug: 'maxfiylik-siyosati',
      titleUz: 'Maxfiylik siyosati',
      titleRu: 'Политика конфиденциальности',
      contentUz: pageDoc('Mijozning ismi, telefoni va manzili faqat buyurtmani bajarish uchun ishlatiladi.'),
      contentRu: pageDoc('Имя, телефон и адрес клиента используются только для выполнения заказа.'),
      position: 4,
    }),
  ];
}

const hasContent = (value: EditorContent | null) =>
  typeof value === 'string' ? value.trim() !== '' : docHasContent(value);
const ruMissing = (row: FakePageRow) => !row.titleRu || !hasContent(row.contentRu);

function listItem(state: FakePagesState, row: FakePageRow): PageListItem {
  return {
    id: row.id,
    slug: row.slug,
    titleUz: row.titleUz,
    status: row.status,
    statusLabel: STATUS_LABELS[row.status],
    showInFooter: row.showInFooter,
    position: row.position,
    isSystem: SYSTEM_SLUGS.includes(row.slug),
    ruMissing: state.ruEnabled && ruMissing(row),
    updatedAt: row.updatedAt,
  };
}

function adminView(state: FakePagesState, row: FakePageRow): Page {
  const warnings: PageWarning[] = [];
  if (state.ruEnabled && ruMissing(row)) {
    warnings.push({
      code: 'RU_MISSING',
      message: `«${row.titleUz}» sahifasining ruscha matni yoʻq — rus tilidagi saytda oʻzbekcha matn chiqadi`,
    });
  }
  if (LEGAL.has(row.slug) && row.status !== 'PUBLISHED') {
    warnings.push({
      code: 'LEGAL_PAGE_HIDDEN',
      message: "Sahifa qoralamada — buyurtma formasidagi va footerdagi havola ko'rinmaydi",
    });
  }
  if (!hasContent(row.contentUz)) warnings.push({ code: 'EMPTY', message: "O'zbekcha matn bo'sh" });
  return {
    ...structuredClone(row),
    statusLabel: STATUS_LABELS[row.status],
    isSystem: SYSTEM_SLUGS.includes(row.slug),
    languages: { uz: hasContent(row.contentUz), ru: !ruMissing(row) },
    warnings,
  };
}

/** Sayt: nashr etilgan sahifa (`GET /site/pages/:slug`); qoralama yoki yo'q — null (404) */
export function sitePage(state: FakePagesState, slug: string, lang: 'uz' | 'ru' = 'uz') {
  const row = state.rows.find((item) => item.slug === slug);
  if (!row || row.status !== 'PUBLISHED') return null;
  const ru = lang === 'ru' && hasContent(row.contentRu);
  return {
    title: lang === 'ru' && row.titleRu ? row.titleRu : row.titleUz,
    content: ru ? row.contentRu : row.contentUz,
    fallback: lang === 'ru' && (!ru || !row.titleRu),
  };
}

/** Sayt: footer va menyudagi sahifalar (`footerPages`) */
export function siteFooter(state: FakePagesState, lang: 'uz' | 'ru' = 'uz') {
  return [...state.rows]
    .filter((row) => row.status === 'PUBLISHED' && row.showInFooter)
    .sort((a, b) => a.position - b.position || a.id - b.id)
    .map((row) => ({ slug: row.slug, title: lang === 'ru' && row.titleRu ? row.titleRu : row.titleUz }));
}

const TEXT_FIELDS = ['titleRu', 'seoTitleUz', 'seoTitleRu', 'seoDescriptionUz', 'seoDescriptionRu'] as const;
const ALLOWED = new Set([
  'slug',
  'titleUz',
  ...TEXT_FIELDS,
  'contentUz',
  'contentRu',
  'status',
  'showInFooter',
  'position',
]);

/** pages.schemas.ts: qat'iy obyekt, manzil qoidasi, sarlavha */
function validate(body: Record<string, unknown>, create: boolean): { field: string; message: string }[] {
  const errors: { field: string; message: string }[] = [];
  for (const key of Object.keys(body)) {
    if (!ALLOWED.has(key) && !(key === 'version' && !create)) errors.push({ field: key, message: 'Nomaʼlum maydon' });
  }
  if (create || 'titleUz' in body) {
    if (typeof body.titleUz !== 'string' || !body.titleUz.trim())
      errors.push({ field: 'titleUz', message: 'Sarlavhani kiriting' });
  }
  if (typeof body.slug === 'string' && body.slug.trim()) {
    const slug = body.slug.trim().toLowerCase();
    if (slug.length > 200 || !SLUG_PATTERN.test(slug)) {
      errors.push({
        field: 'slug',
        message: 'Manzil: kichik lotin harflari, raqam va «-» (masalan, qaytarish-shartlari)',
      });
    }
  }
  if ('status' in body && body.status !== 'DRAFT' && body.status !== 'PUBLISHED') {
    errors.push({ field: 'status', message: 'Holat: DRAFT yoki PUBLISHED' });
  }
  return errors;
}

/** Bo'sh hujjat — null (API tozalagichi ko'rinadigan narsa qolmasa null saqlaydi) */
const cleanContent = (value: unknown): EditorContent | null =>
  typeof value === 'string' ? value.trim() || null : hasContent(value as EditorDoc) ? (value as EditorDoc) : null;

function applyBody(row: FakePageRow, body: Record<string, unknown>) {
  if (typeof body.titleUz === 'string') row.titleUz = body.titleUz.trim();
  for (const key of TEXT_FIELDS) {
    if (key in body) row[key] = typeof body[key] === 'string' ? (body[key] as string).trim() || null : null;
  }
  for (const key of ['contentUz', 'contentRu'] as const) {
    if (key in body) row[key] = cleanContent(body[key]);
  }
  if (typeof body.showInFooter === 'boolean') row.showInFooter = body.showInFooter;
  if (typeof body.position === 'number') row.position = body.position;
}

export function installFakePages(
  initial: Partial<Omit<FakePagesState, 'calls' | 'failNext' | 'hold'>> = {},
): FakePagesState {
  const state: FakePagesState = {
    rows: initial.rows ?? seedPages(),
    ruEnabled: initial.ruEnabled ?? true,
    calls: [],
    failNext: null,
    hold: null,
  };

  const previous = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const path = url.pathname;
    // Sahifalar bo'limi sozlamalardan faqat rus tili yoqilganini o'qiydi (`installFakeSettings` siz)
    if (path === '/admin/settings' && method === 'GET') return json(200, { languages: { ruEnabled: state.ruEnabled } });
    if (!path.startsWith('/admin/pages')) return previous(input, init);

    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    state.calls.push(`${method} ${path}${typeof init.body === 'string' ? ` ${init.body}` : ''}`);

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

    const now = new Date().toISOString();
    if (path === '/admin/pages' && method === 'GET') {
      const items = [...state.rows]
        .sort((a, b) => a.position - b.position || a.id - b.id)
        .map((row) => listItem(state, row));
      return json(200, { items });
    }

    if (path === '/admin/pages' && method === 'POST') {
      const errors = validate(body, true);
      if (errors.length) return invalid(errors);
      const slug =
        typeof body.slug === 'string' && body.slug.trim()
          ? body.slug.trim().toLowerCase()
          : slugify(String(body.titleUz));
      if (!slug) return invalid([{ field: 'slug', message: 'Manzilni kiriting' }]);
      if (state.rows.some((row) => row.slug === slug)) return slugTaken();
      if (slug.length > SLUG_DB_MAX) return valueTooLong();
      const status = (body.status as PageStatus | undefined) ?? 'DRAFT';
      const row = makePage(Math.max(0, ...state.rows.map((item) => item.id)) + 1, {
        slug,
        titleRu: null,
        contentUz: null,
        contentRu: null,
        status,
        showInFooter: false,
        position: Math.max(-1, ...state.rows.map((item) => item.position)) + 1,
        publishedAt: status === 'PUBLISHED' ? now : null,
        createdAt: now,
        updatedAt: now,
      });
      applyBody(row, body);
      state.rows.push(row);
      return json(201, adminView(state, row));
    }

    const match = /^\/admin\/pages\/(\d+)(\/draft)?$/.exec(path);
    const row = match ? state.rows.find((item) => item.id === Number(match[1])) : undefined;
    if (!row) return apiError(404, 'NOT_FOUND', 'Sahifa topilmadi');

    if (match?.[2]) {
      if (method !== 'PUT') return apiError(404, 'NOT_FOUND', 'Topilmadi');
      const data = (body.data ?? {}) as Record<string, unknown>;
      row.draft = structuredClone(data);
      row.draftSavedAt = now;
      // Prisma `@updatedAt` — avtosaqlash ham «Oxirgi oʻzgarish» ni yangilaydi
      row.updatedAt = now;
      return json(200, { draftSavedAt: now });
    }

    if (method === 'GET') return json(200, adminView(state, row));

    if (method === 'PATCH') {
      const errors = validate(body, false);
      if (typeof body.version !== 'number') errors.push({ field: 'version', message: 'version majburiy' });
      if (errors.length) return invalid(errors);
      if (body.version !== row.version) {
        return apiError(
          409,
          'VERSION_CONFLICT',
          "Bu sahifani boshqa admin o'zgartirdi. Sahifani yangilang",
          undefined,
          {
            currentVersion: row.version,
          },
        );
      }
      const slug = typeof body.slug === 'string' && body.slug.trim() ? body.slug.trim().toLowerCase() : undefined;
      if (slug !== undefined && slug !== row.slug) {
        if (SYSTEM_SLUGS.includes(row.slug)) {
          return apiError(
            400,
            'SYSTEM_PAGE',
            "Bu doimiy sahifa — manzilini o'zgartirib bo'lmaydi (sayt va buyurtma formasi unga havola qiladi)",
            [{ field: 'slug', message: "Doimiy sahifa manzili o'zgarmaydi" }],
          );
        }
        if (state.rows.some((item) => item.slug === slug)) return slugTaken();
        if (slug.length > SLUG_DB_MAX) return valueTooLong();
        row.slug = slug;
      }
      applyBody(row, body);
      if (body.status === 'DRAFT' || body.status === 'PUBLISHED') row.status = body.status;
      if (row.status === 'PUBLISHED' && !row.publishedAt) row.publishedAt = now;
      row.draft = null;
      row.draftSavedAt = null;
      row.version += 1;
      row.updatedAt = now;
      return json(200, adminView(state, row));
    }

    if (method === 'DELETE') {
      if (SYSTEM_SLUGS.includes(row.slug)) {
        return apiError(
          409,
          'SYSTEM_PAGE',
          "Bu doimiy sahifa — o'chirib bo'lmaydi. Saytda ko'rinmasin desangiz, qoralama qiling",
        );
      }
      state.rows = state.rows.filter((item) => item !== row);
      return new Response(null, { status: 204 });
    }
    return apiError(404, 'NOT_FOUND', 'Topilmadi');
  });

  return state;
}
