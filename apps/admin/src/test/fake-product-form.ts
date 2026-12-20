import { vi } from 'vitest';
import type { MediaItem } from '@/api/media';
import type { ProductAttribute, ProductFull, ProductInput, ProductPatch, ProductStatus } from '@/api/products';
import type { FakeApiState } from './fake-api';
import { CATEGORIES } from './fake-products';

/**
 * Mahsulot formasi (ADM-05) uchun soxta API: to'liq mahsulot, yaratish, tahrirlash (versiya, artikul band, nashr
 * shartlari), avtosaqlash (`PUT …/draft`), media va rasm yuklash (XMLHttpRequest — foizi bilan, qo'lda boshqariladi).
 * `installFakeApi` dan keyin o'rnatiladi; boshqa so'rovlar unga o'tadi.
 */

const STATUS_LABELS: Record<ProductStatus, string> = {
  DRAFT: 'Qoralama',
  PUBLISHED: 'Nashr etilgan',
  HIDDEN: 'Yashirilgan',
};

const CATEGORY_INFO = new Map<number, { id: number; slug: string; name: string; path: string }>(
  CATEGORIES.flatMap((parent) => [
    [parent.id, { id: parent.id, slug: `kategoriya-${parent.id}`, name: parent.nameUz, path: parent.nameUz }] as const,
    ...parent.children.map(
      (child) =>
        [
          child.id,
          {
            id: child.id,
            slug: `kategoriya-${child.id}`,
            name: child.nameUz,
            path: `${parent.nameUz} › ${child.nameUz}`,
          },
        ] as const,
    ),
  ]),
);

const slugOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/[ʻʼ‘’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'mahsulot';

export function makeFullProduct(id: number, patch: Partial<ProductFull> = {}): ProductFull {
  const price = patch.price ?? 239_000;
  const salePrice = patch.salePrice ?? null;
  const status = patch.status ?? 'PUBLISHED';
  const slug = patch.slug ?? `mahsulot-${id}`;
  const categoryId = patch.categoryId === undefined ? 6 : patch.categoryId;
  return {
    id,
    sku: `NF-${1000 + id}`,
    slug,
    nameUz: `Mahsulot ${id}`,
    nameRu: null,
    statusLabel: STATUS_LABELS[status],
    category: categoryId === null ? null : (CATEGORY_INFO.get(categoryId) ?? null),
    categoryId,
    effectivePrice: salePrice ?? price,
    discountPercent: salePrice === null ? null : Math.round((1 - salePrice / price) * 100),
    costPrice: null,
    stock: 12,
    isMadeToOrder: false,
    availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 12 },
    isNew: false,
    isHit: false,
    viewCount: 0,
    orderCount: 0,
    version: 1,
    publishedAt: status === 'PUBLISHED' ? '2026-11-20T10:00:00.000Z' : null,
    updatedAt: '2026-12-01T09:00:00.000Z',
    createdAt: '2026-11-01T09:00:00.000Z',
    activePromotion: null,
    shortDescriptionUz: null,
    shortDescriptionRu: null,
    descriptionUz: null,
    descriptionRu: null,
    deliveryTermsUz: null,
    deliveryTermsRu: null,
    brand: null,
    videoUrl: null,
    seoTitleUz: null,
    seoTitleRu: null,
    seoDescriptionUz: null,
    seoDescriptionRu: null,
    searchKeywords: null,
    saleEndsAt: null,
    images: [],
    attributes: [],
    oldSlugs: [],
    links: {
      productPage: { uz: `/uz/product/${slug}`, ru: `/ru/product/${slug}` },
      orderPage: { uz: `/uz/order/${slug}`, ru: `/ru/order/${slug}` },
    },
    draft: null,
    draftSavedAt: null,
    warnings: [],
    ...patch,
    status,
    price,
    salePrice,
  };
}

export function makeMedia(id: number, name = `rasm-${id}.jpg`): MediaItem {
  return {
    id,
    kind: 'image',
    mimeType: 'image/jpeg',
    originalName: name,
    sizeBytes: 1000,
    width: 800,
    height: 800,
    status: 'READY',
    statusLabel: 'Tayyor',
    error: null,
    url: `https://cdn.test/media/${id}.jpg`,
    sources: [],
    variants: [],
    ogImage: null,
    createdAt: '2026-12-08T09:00:00.000Z',
  };
}

/** Yuklanayotgan fayl (XMLHttpRequest): test foizini, tugashini yoki xatosini o'zi belgilaydi */
export interface FakeUpload {
  files: File[];
  aborted: boolean;
  progress(fraction: number): void;
  succeed(): MediaItem[];
  fail(status: number, code: string, message: string): void;
  networkError(): void;
}

export interface FakeFormState {
  products: ProductFull[];
  media: Map<number, MediaItem>;
  /** `POST /admin/products {…}`, `PATCH /admin/products/5 {…}`, `PUT /admin/products/5/draft` */
  calls: string[];
  bodies: { method: string; path: string; body: unknown }[];
  uploads: FakeUpload[];
  /** Fayl yuborilishi bilan muvaffaqiyatli tugasin */
  autoUpload: boolean;
  /** Server bilan aloqa yo'q (fetch tashlaydi) */
  offline: boolean;
  takenSkus: Set<string>;
  /** Berilsa — `POST`/`PATCH` javobi shu tugagach (sekin internet: so'rov paytida yozish) */
  writeGate: Promise<unknown> | null;
  /** Shuncha `POST`/`PATCH` serverda bajariladi, lekin javobi yo'qoladi (504 — shlyuz javob kutib qoldi) */
  lostResponses: number;
  /** Shuncha `GET /admin/categories` 500 bilan tugaydi */
  failCategories: number;
  /** Shuncha `GET /admin/products` (ro'yxat) 500 bilan tugaydi */
  failList: number;
  /** Berilsa — keyingi `POST`/`PATCH` shu maydon xatolari bilan 400 qaytaradi (bir marta) */
  nextFieldErrors: { field: string; message: string }[] | null;
}

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const apiError = (status: number, code: string, message: string, extra: object = {}) =>
  json(status, { statusCode: status, code, message, path: '/', requestId: 'test', timestamp: '', ...extra });

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function installFakeProductForm(api: FakeApiState, products: ProductFull[] = []): FakeFormState {
  const state: FakeFormState = {
    products,
    media: new Map(),
    calls: [],
    bodies: [],
    uploads: [],
    autoUpload: true,
    offline: false,
    takenSkus: new Set(['NF-9999']),
    writeGate: null,
    lostResponses: 0,
    failCategories: 0,
    failList: 0,
    nextFieldErrors: null,
  };
  const base = globalThis.fetch;
  let nextId = Math.max(100, ...products.map((product) => product.id)) + 1;
  let nextMedia = 500;

  const imagesOf = (images: ProductInput['images']) =>
    (images ?? []).map((image, position) => {
      const media = state.media.get(image.mediaId);
      return {
        mediaId: image.mediaId,
        position,
        url: media?.url ?? `https://cdn.test/media/${image.mediaId}.jpg`,
        thumbnailUrl: null,
        width: 800,
        height: 800,
        status: 'READY' as const,
        altUz: image.altUz ?? null,
        altRu: image.altRu ?? null,
      };
    });

  /** API qoidalari: nashr uchun nom, kategoriya va narx; narx 0 dan katta */
  const publishErrors = (product: ProductFull) => [
    ...(product.nameUz.trim() ? [] : [{ field: 'nameUz', message: 'Nashr uchun nom kerak' }]),
    ...(product.categoryId ? [] : [{ field: 'categoryId', message: 'Nashr uchun kategoriya tanlang' }]),
    ...(product.price > 0 ? [] : [{ field: 'price', message: 'Nashr uchun narx 0 dan katta boʻlishi kerak' }]),
  ];

  const apply = (product: ProductFull, input: Partial<ProductInput>) => {
    const { images, attributes, categoryId, ...rest } = input;
    Object.assign(product, rest);
    if (images) product.images = imagesOf(images);
    if (attributes) product.attributes = attributes as ProductAttribute[];
    if (categoryId !== undefined) {
      product.categoryId = categoryId;
      product.category = categoryId === null ? null : (CATEGORY_INFO.get(categoryId) ?? null);
    }
    if (input.nameUz !== undefined && input.slug === undefined && !product.slug) product.slug = slugOf(input.nameUz);
    if (input.price !== undefined && product.activePromotion && product.discountPercent) {
      product.salePrice = Math.round((product.price * (100 - product.discountPercent)) / 100);
    }
    product.effectivePrice = product.salePrice ?? product.price;
    product.statusLabel = STATUS_LABELS[product.status];
    product.links = {
      productPage: { uz: `/uz/product/${product.slug}`, ru: `/ru/product/${product.slug}` },
      orderPage: { uz: `/uz/order/${product.slug}`, ru: `/ru/order/${product.slug}` },
    };
    product.warnings =
      typeof product.costPrice === 'number' && product.price < product.costPrice
        ? [{ code: 'PRICE_BELOW_COST', message: 'Narx tannarxdan past' }]
        : [];
  };

  const handle = (url: URL, method: string, body: unknown): Response => {
    const path = url.pathname;
    if (path === '/admin/categories' && method === 'GET') {
      if (state.failCategories > 0) {
        state.failCategories -= 1;
        return apiError(500, 'INTERNAL_ERROR', 'Kutilmagan xato');
      }
      return json(200, { items: CATEGORIES, totals: {} });
    }
    if ((method === 'POST' || method === 'PATCH') && path.startsWith('/admin/products') && state.nextFieldErrors) {
      const fields = state.nextFieldErrors;
      state.nextFieldErrors = null;
      return apiError(400, 'VALIDATION_ERROR', 'Maʼlumotlar notoʻgʻri toʻldirilgan', { fields });
    }

    // Ro'yxat (qidiruv) — oxirgi o'zgarganlar birinchi
    if (path === '/admin/products' && method === 'GET') {
      if (state.failList > 0) {
        state.failList -= 1;
        return apiError(500, 'INTERNAL_ERROR', 'Kutilmagan xato');
      }
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      // API: `q: z.string().trim().min(1).max(100)` (`product.schemas.ts`)
      if (q.length > 100) {
        return apiError(400, 'VALIDATION_ERROR', 'Maʼlumotlar notoʻgʻri toʻldirilgan', {
          fields: [{ field: 'q', message: 'Too big: expected string to have <=100 characters' }],
        });
      }
      const items = state.products
        .filter((product) => product.nameUz.toLowerCase().includes(q))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((product) => ({ ...clone(product), image: null }));
      const count = (status: ProductStatus) => items.filter((product) => product.status === status).length;
      return json(200, {
        items,
        total: items.length,
        page: 1,
        pageSize: 20,
        statusCounts: {
          all: items.length,
          DRAFT: count('DRAFT'),
          PUBLISHED: count('PUBLISHED'),
          HIDDEN: count('HIDDEN'),
        },
      });
    }

    const mediaMatch = /^\/admin\/media\/(\d+)$/.exec(path);
    if (mediaMatch && method === 'GET') {
      const media = state.media.get(Number(mediaMatch[1]));
      return media ? json(200, media) : apiError(404, 'NOT_FOUND', 'Fayl topilmadi');
    }

    if (path === '/admin/products' && method === 'POST') {
      const input = body as ProductInput;
      if (!input.nameUz?.trim()) {
        return apiError(400, 'VALIDATION_ERROR', 'Maʼlumot notoʻgʻri', {
          fields: [{ field: 'nameUz', message: 'Nomini kiriting' }],
        });
      }
      if (input.sku && state.takenSkus.has(input.sku)) {
        return apiError(409, 'SKU_TAKEN', 'Bu artikul band', {
          fields: [{ field: 'sku', message: 'Bu artikul band' }],
        });
      }
      const id = nextId++;
      const product = makeFullProduct(id, {
        nameUz: '',
        slug: input.slug ?? slugOf(input.nameUz),
        status: input.status ?? 'DRAFT',
        categoryId: null,
        stock: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      apply(product, input);
      if (!input.sku) product.sku = `NF-${1000 + id}`;
      if (product.status === 'PUBLISHED' && publishErrors(product).length) {
        return apiError(400, 'NOT_PUBLISHABLE', 'Nashr uchun majburiy maydonlar toʻldirilmagan', {
          fields: publishErrors(product),
        });
      }
      state.products.push(product);
      return json(201, clone(product));
    }

    const match = /^\/admin\/products\/(\d+)(\/draft)?$/.exec(path);
    const product = match ? state.products.find((item) => item.id === Number(match[1])) : undefined;
    if (match && !product) return apiError(404, 'NOT_FOUND', 'Mahsulot topilmadi');
    if (!product) return apiError(404, 'NOT_FOUND', 'Topilmadi');

    if (match?.[2] && method === 'PUT') {
      product.draft = (body as { data: Record<string, unknown> }).data;
      product.draftSavedAt = new Date().toISOString();
      return json(200, { draftSavedAt: product.draftSavedAt });
    }
    if (method === 'GET') return json(200, clone(product));
    if (method === 'PATCH') {
      const { version, ...changes } = body as ProductPatch;
      if (version !== product.version) {
        return apiError(409, 'VERSION_CONFLICT', 'Bu mahsulotni boshqa admin oʻzgartirdi', {
          details: { currentVersion: product.version, updatedAt: product.updatedAt },
        });
      }
      if (changes.sku && changes.sku !== product.sku && state.takenSkus.has(changes.sku)) {
        return apiError(409, 'SKU_TAKEN', 'Bu artikul band', {
          fields: [{ field: 'sku', message: 'Bu artikul band' }],
        });
      }
      const next = clone(product);
      apply(next, changes);
      if (next.status === 'PUBLISHED' && publishErrors(next).length) {
        return apiError(400, 'NOT_PUBLISHABLE', 'Nashr uchun majburiy maydonlar toʻldirilmagan', {
          fields: publishErrors(next),
        });
      }
      Object.assign(product, next, {
        version: product.version + 1,
        updatedAt: new Date().toISOString(),
        draft: null,
        draftSavedAt: null,
      });
      return json(200, clone(product));
    }
    return apiError(404, 'NOT_FOUND', 'Topilmadi');
  };

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const owned =
      url.pathname.startsWith('/admin/products') ||
      url.pathname.startsWith('/admin/media') ||
      url.pathname === '/admin/categories';
    if (!owned || typeof api.me !== 'object' || api.me === null) return base(input, init);
    if (state.offline) throw new TypeError('Failed to fetch');
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    state.calls.push(`${method} ${url.pathname}${body === undefined ? '' : ` ${JSON.stringify(body)}`}`);
    state.bodies.push({ method, path: url.pathname, body });
    if ((method === 'POST' || method === 'PATCH') && url.pathname.startsWith('/admin/products') && state.writeGate) {
      await state.writeGate;
    }
    const response = handle(url, method, body);
    if (
      (method === 'POST' || method === 'PATCH') &&
      url.pathname.startsWith('/admin/products') &&
      state.lostResponses > 0
    ) {
      state.lostResponses -= 1;
      return new Response('Gateway Timeout', { status: 504, headers: { 'Content-Type': 'text/plain' } });
    }
    return response;
  });

  class FakeXhr {
    upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    onabort: (() => void) | null = null;
    status = 0;
    responseText = '';
    timeout = 0;
    withCredentials = false;
    private finished = false;
    private record: FakeUpload | null = null;

    open() {}
    setRequestHeader() {}

    private finish(status: number, payload: unknown) {
      if (this.finished) return;
      this.finished = true;
      this.status = status;
      this.responseText = JSON.stringify(payload);
      this.onload?.();
    }

    send(form: FormData) {
      const files = form.getAll('files').filter((item): item is File => item instanceof File);
      const record: FakeUpload = {
        files,
        aborted: false,
        progress: (fraction) => {
          if (this.finished) return;
          this.upload.onprogress?.({ lengthComputable: true, loaded: fraction * 100, total: 100 } as ProgressEvent);
        },
        succeed: () => {
          const items = files.map((file) => {
            const media = makeMedia(nextMedia++, file.name);
            state.media.set(media.id, media);
            return media;
          });
          this.finish(201, items);
          return items;
        },
        fail: (status, code, message) => this.finish(status, { statusCode: status, code, message }),
        networkError: () => {
          if (this.finished) return;
          this.finished = true;
          this.onerror?.();
        },
      };
      this.record = record;
      state.uploads.push(record);
      if (state.autoUpload) queueMicrotask(() => record.succeed());
    }

    abort() {
      if (this.finished) return;
      this.finished = true;
      if (this.record) this.record.aborted = true;
      this.onabort?.();
    }
  }
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  return state;
}

/** Kichik test rasmi */
export const imageFile = (name: string, type = 'image/jpeg', size = 2048) =>
  new File([new Uint8Array(size)], name, { type });
