import { vi } from 'vitest';
import type {
  PromotionAnalysis,
  PromotionInput,
  PromotionListItem,
  PromotionPreviewInput,
  PromotionStatus,
} from '@/api/promotions';
import {
  discountBadge,
  isTashkentTime,
  salePriceFor,
  STATUS_LABEL,
  tashkentNow,
  tashkentToMs,
} from '@/sections/promotions/format';
import type { FakeApiState } from './fake-api';
import { CATEGORIES, type FakeProduct } from './fake-products';

/**
 * Aksiyalar API'sining soxta nusxasi (apps/api/src/promotions bilan bir xil shakl va qoidalar): ro'yxat va holat
 * sonlari, bitta aksiya tahlili bilan, oldindan ko'rish (qamrov, yaxlitlash, tannarx, to'qnashuv), yaratish va
 * tahrirlash (tekshiruvlar bilan), «Saytda» yoqish/o'chirish, o'chirish.
 * `installFakeApi` va `installFakeProducts` dan keyin o'rnatiladi (mahsulotlar o'sha ro'yxatdan olinadi).
 */

export interface FakePromotion {
  id: number;
  nameUz: string;
  nameRu: string | null;
  descriptionUz: string | null;
  descriptionRu: string | null;
  type: PromotionInput['type'];
  value: number;
  rounding: PromotionInput['rounding'];
  scope: PromotionInput['scope'];
  productIds: number[];
  categoryIds: number[];
  status: PromotionStatus;
  startsAtLocal: string;
  endsAtLocal: string;
  showTimer: boolean;
  showOnHome: boolean;
  updatedAt: string;
}

export interface FakePromotionsState {
  promotions: FakePromotion[];
  /** `POST /admin/promotions {…}`, `GET /admin/promotions/3` … */
  calls: string[];
}

const DAY = 86_400_000;
/** Toshkent vaqti hozirdan `days` kun keyin (manfiy — oldin), daqiqagacha */
export const inDays = (days: number) => tashkentNow(Date.now() + days * DAY);

export function makePromotion(id: number, patch: Partial<FakePromotion> = {}): FakePromotion {
  return {
    id,
    nameUz: `Aksiya ${id}`,
    nameRu: null,
    descriptionUz: null,
    descriptionRu: null,
    type: 'PERCENT',
    value: 20,
    rounding: 1_000,
    scope: 'PRODUCTS',
    productIds: [1, 2],
    categoryIds: [],
    status: 'ACTIVE',
    startsAtLocal: inDays(-2),
    endsAtLocal: inDays(5),
    showTimer: true,
    showOnHome: true,
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...patch,
  };
}

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const apiError = (status: number, code: string, message: string, extra: object = {}) =>
  json(status, { statusCode: status, code, message, path: '/', requestId: 'test', timestamp: '', ...extra });

const invalid = (fields: { field: string; message: string }[]) =>
  apiError(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri to'ldirilgan", { fields });

const parentOf = (categoryId: number | undefined) =>
  CATEGORIES.find((parent) => parent.children.some((child) => child.id === categoryId))?.id ?? null;

type Draft = Pick<FakePromotion, 'type' | 'value' | 'rounding' | 'scope' | 'productIds' | 'categoryIds'> & {
  startsAt?: string;
  endsAt?: string;
};

function appliesTo(draft: Pick<Draft, 'scope' | 'productIds' | 'categoryIds'>, product: FakeProduct): boolean {
  if (draft.scope === 'ALL') return true;
  if (draft.scope === 'PRODUCTS') return draft.productIds.includes(product.id);
  const categoryId = product.category?.id;
  return (
    (categoryId !== undefined && draft.categoryIds.includes(categoryId)) ||
    draft.categoryIds.includes(parentOf(categoryId) ?? -1)
  );
}

/** API `draftErrors` */
function draftErrors(draft: Draft) {
  const errors: { field: string; message: string }[] = [];
  if (draft.type === 'PERCENT' && (draft.value < 1 || draft.value > 99)) {
    errors.push({ field: 'value', message: "Foiz 1 dan 99 gacha bo'lishi kerak" });
  }
  if (draft.scope === 'PRODUCTS' && !draft.productIds.length) {
    errors.push({ field: 'productIds', message: 'Kamida bitta mahsulot tanlang' });
  }
  if (draft.scope === 'CATEGORIES' && !draft.categoryIds.length) {
    errors.push({ field: 'categoryIds', message: 'Kamida bitta kategoriya tanlang' });
  }
  if (draft.startsAt && draft.endsAt && tashkentToMs(draft.endsAt) <= tashkentToMs(draft.startsAt)) {
    errors.push({ field: 'endsAt', message: "Tugash vaqti boshlanishdan keyin bo'lishi kerak" });
  }
  return errors;
}

function statusAt(startsAt: string, endsAt: string): PromotionStatus {
  const now = Date.now();
  if (tashkentToMs(endsAt) <= now) return 'ENDED';
  return tashkentToMs(startsAt) <= now ? 'ACTIVE' : 'SCHEDULED';
}

export function installFakePromotions(
  api: FakeApiState,
  initial: FakePromotion[],
  products: () => FakeProduct[],
): FakePromotionsState {
  const state: FakePromotionsState = { promotions: initial, calls: [] };
  const base = globalThis.fetch;
  let nextId = Math.max(0, ...initial.map((promotion) => promotion.id)) + 1;

  const analyze = (draft: Draft, excludeId?: number): PromotionAnalysis => {
    const inScope = products()
      .filter((product) => product.status === 'PUBLISHED' && appliesTo(draft, product))
      .sort((a, b) => a.id - b.id);
    const sample: PromotionAnalysis['sample'] = [];
    const belowCost: PromotionAnalysis['belowCost'] = [];
    let affected = 0;
    for (const product of inScope) {
      const salePrice = salePriceFor(product.price, draft.type, draft.value, draft.rounding);
      if (salePrice === null) continue;
      affected++;
      const brief = {
        id: product.id,
        nameUz: product.nameUz,
        sku: product.sku,
        price: product.price,
        salePrice,
        costPrice: product.costPrice,
      };
      if (sample.length < 5)
        sample.push({ ...brief, discountPercent: Math.round((1 - salePrice / product.price) * 100) });
      if (typeof product.costPrice === 'number' && salePrice < product.costPrice) belowCost.push(brief);
    }
    const overlaps = state.promotions
      .filter((other) => other.status === 'ACTIVE' || other.status === 'SCHEDULED')
      .filter((other) => other.id !== excludeId)
      .filter(
        (other) =>
          !draft.startsAt ||
          !draft.endsAt ||
          (tashkentToMs(other.startsAtLocal) < tashkentToMs(draft.endsAt) &&
            tashkentToMs(other.endsAtLocal) > tashkentToMs(draft.startsAt)),
      )
      .map((other) => ({
        id: other.id,
        name: other.nameUz,
        status: other.status,
        badge: discountBadge(other.type, other.value),
        sharedCount: inScope.filter((product) => appliesTo(other, product)).length,
      }))
      .filter((overlap) => overlap.sharedCount > 0);
    return {
      scopeCount: inScope.length,
      affectedCount: affected,
      notDiscountedCount: inScope.length - affected,
      sample,
      belowCost: belowCost.slice(0, 20),
      belowCostCount: belowCost.length,
      overlaps,
    };
  };

  const draftOf = (promotion: FakePromotion): Draft => ({
    ...promotion,
    startsAt: promotion.startsAtLocal,
    endsAt: promotion.endsAtLocal,
  });

  const view = (promotion: FakePromotion) => ({
    id: promotion.id,
    nameUz: promotion.nameUz,
    nameRu: promotion.nameRu,
    descriptionUz: promotion.descriptionUz,
    descriptionRu: promotion.descriptionRu,
    type: promotion.type,
    value: promotion.value,
    rounding: promotion.rounding,
    badge: discountBadge(promotion.type, promotion.value),
    scope: promotion.scope,
    productIds: promotion.scope === 'PRODUCTS' ? promotion.productIds : [],
    categoryIds: promotion.scope === 'CATEGORIES' ? promotion.categoryIds : [],
    status: promotion.status,
    statusLabel: STATUS_LABEL[promotion.status],
    enabled: promotion.status !== 'DISABLED',
    startsAt: new Date(tashkentToMs(promotion.startsAtLocal)).toISOString(),
    endsAt: new Date(tashkentToMs(promotion.endsAtLocal)).toISOString(),
    startsAtLocal: promotion.startsAtLocal,
    endsAtLocal: promotion.endsAtLocal,
    showTimer: promotion.showTimer,
    showOnHome: promotion.showOnHome,
    disabledAt: null,
    appliedCount: promotion.status === 'ACTIVE' ? analyze(draftOf(promotion), promotion.id).affectedCount : 0,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: promotion.updatedAt,
  });

  const respond = (promotion: FakePromotion, status = 200) => {
    const analysis = analyze(draftOf(promotion), promotion.id);
    const warnings = [
      ...(analysis.belowCostCount
        ? [
            {
              code: 'SALE_BELOW_COST',
              message: `${analysis.belowCostCount} ta mahsulotda chegirmali narx tannarxdan past`,
            },
          ]
        : []),
      ...analysis.overlaps.map((overlap) => ({ code: 'OVERLAP', message: `${overlap.sharedCount} ta mahsulot` })),
    ];
    return json(status, { ...view(promotion), analysis, warnings });
  };

  const checkReferences = (draft: Draft) => {
    if (draft.scope === 'PRODUCTS') {
      const missing = draft.productIds.filter((id) => !products().some((product) => product.id === id)).length;
      if (missing) return [{ field: 'productIds', message: `${missing} ta mahsulot topilmadi` }];
    }
    return [];
  };

  const amountErrors = (draft: Draft, analysis: PromotionAnalysis) =>
    draft.type === 'AMOUNT' && analysis.notDiscountedCount > 0
      ? [
          {
            field: 'value',
            message: `Chegirma summasi ${analysis.notDiscountedCount} ta mahsulot narxidan katta yoki teng — summani kamaytiring yoki qamrovni toraytiring`,
          },
        ]
      : [];

  const touch = (promotion: FakePromotion) => {
    promotion.updatedAt = new Date(Date.now() + state.calls.length).toISOString();
  };

  const handle = (url: URL, method: string, body: unknown): Response => {
    const path = url.pathname;
    if (path === '/admin/promotions' && method === 'GET') {
      const status = url.searchParams.get('status');
      const counts = { all: state.promotions.length, SCHEDULED: 0, ACTIVE: 0, ENDED: 0, DISABLED: 0 };
      for (const promotion of state.promotions) counts[promotion.status] += 1;
      const items: PromotionListItem[] = [...state.promotions]
        .filter((promotion) => !status || promotion.status === status)
        .sort((a, b) => b.startsAtLocal.localeCompare(a.startsAtLocal) || b.id - a.id)
        .map((promotion) => {
          const live = promotion.status === 'ACTIVE' || promotion.status === 'SCHEDULED';
          const analysis = live ? analyze(draftOf(promotion), promotion.id) : null;
          return {
            ...view(promotion),
            belowCostCount: analysis?.belowCostCount ?? 0,
            belowCost: analysis?.belowCost.slice(0, 5) ?? [],
          };
        });
      return json(200, { items, statusCounts: counts });
    }

    if (path === '/admin/promotions/preview' && method === 'POST') {
      const input = body as PromotionPreviewInput;
      const draft: Draft = { ...input, productIds: input.productIds ?? [], categoryIds: input.categoryIds ?? [] };
      const errors = [...draftErrors(draft), ...checkReferences(draft)];
      if (errors.length) return invalid(errors);
      return json(200, analyze(draft, input.excludePromotionId));
    }

    if (path === '/admin/promotions' && method === 'POST') {
      const input = body as PromotionInput;
      const draft: Draft = { ...input, productIds: input.productIds ?? [], categoryIds: input.categoryIds ?? [] };
      const errors = [
        ...(input.nameUz?.trim() ? [] : [{ field: 'nameUz', message: 'Aksiya nomini kiriting' }]),
        ...(isTashkentTime(input.startsAt) ? [] : [{ field: 'startsAt', message: "Bunday sana-vaqt yo'q" }]),
        ...(isTashkentTime(input.endsAt) ? [] : [{ field: 'endsAt', message: "Bunday sana-vaqt yo'q" }]),
        ...draftErrors(draft),
        ...checkReferences(draft),
      ];
      if (errors.length) return invalid(errors);
      if (tashkentToMs(input.endsAt) <= Date.now())
        return invalid([{ field: 'endsAt', message: "Tugash vaqti o'tib ketgan" }]);
      const amount = amountErrors(draft, analyze(draft));
      if (amount.length) return invalid(amount);
      const promotion: FakePromotion = {
        id: nextId++,
        nameUz: input.nameUz.trim(),
        nameRu: input.nameRu ?? null,
        descriptionUz: input.descriptionUz ?? null,
        descriptionRu: input.descriptionRu ?? null,
        type: input.type,
        value: input.value,
        rounding: input.rounding,
        scope: input.scope,
        productIds: input.scope === 'PRODUCTS' ? [...new Set(draft.productIds)] : [],
        categoryIds: input.scope === 'CATEGORIES' ? [...new Set(draft.categoryIds)] : [],
        status: statusAt(input.startsAt, input.endsAt),
        startsAtLocal: input.startsAt,
        endsAtLocal: input.endsAt,
        showTimer: input.showTimer ?? true,
        showOnHome: input.showOnHome ?? true,
        updatedAt: new Date().toISOString(),
      };
      state.promotions.push(promotion);
      return respond(promotion, 201);
    }

    const match = /^\/admin\/promotions\/(\d+)(?:\/(enable|disable))?$/.exec(path);
    const promotion = match ? state.promotions.find((item) => item.id === Number(match[1])) : undefined;
    if (match && !promotion) return apiError(404, 'NOT_FOUND', 'Aksiya topilmadi');
    if (!promotion || !match) return apiError(404, 'NOT_FOUND', 'Topilmadi');

    if (match[2] && method === 'POST') {
      promotion.status = match[2] === 'enable' ? statusAt(promotion.startsAtLocal, promotion.endsAtLocal) : 'DISABLED';
      touch(promotion);
      return respond(promotion);
    }
    if (method === 'GET') return json(200, { ...view(promotion), analysis: analyze(draftOf(promotion), promotion.id) });
    if (method === 'DELETE') {
      state.promotions = state.promotions.filter((item) => item.id !== promotion.id);
      return new Response(null, { status: 204 });
    }
    if (method === 'PATCH') {
      const patch = body as Partial<PromotionInput>;
      if (!Object.keys(patch).length) return invalid([{ field: '', message: "Kamida bitta maydonni o'zgartiring" }]);
      const merged: Draft = {
        type: patch.type ?? promotion.type,
        value: patch.value ?? promotion.value,
        rounding: patch.rounding ?? promotion.rounding,
        scope: patch.scope ?? promotion.scope,
        productIds: patch.productIds ?? promotion.productIds,
        categoryIds: patch.categoryIds ?? promotion.categoryIds,
        startsAt: patch.startsAt ?? promotion.startsAtLocal,
        endsAt: patch.endsAt ?? promotion.endsAtLocal,
      };
      const errors = [...draftErrors(merged), ...checkReferences(merged)];
      if (errors.length) return invalid(errors);
      const amount = amountErrors(merged, analyze(merged, promotion.id));
      if (amount.length) return invalid(amount);
      Object.assign(promotion, {
        ...(patch.nameUz !== undefined ? { nameUz: patch.nameUz } : {}),
        ...(patch.nameRu !== undefined ? { nameRu: patch.nameRu } : {}),
        ...(patch.descriptionUz !== undefined ? { descriptionUz: patch.descriptionUz } : {}),
        ...(patch.descriptionRu !== undefined ? { descriptionRu: patch.descriptionRu } : {}),
        ...(patch.showTimer !== undefined ? { showTimer: patch.showTimer } : {}),
        ...(patch.showOnHome !== undefined ? { showOnHome: patch.showOnHome } : {}),
        type: merged.type,
        value: merged.value,
        rounding: merged.rounding,
        scope: merged.scope,
        productIds: merged.productIds,
        categoryIds: merged.categoryIds,
        startsAtLocal: merged.startsAt,
        endsAtLocal: merged.endsAt,
        status: promotion.status === 'DISABLED' ? 'DISABLED' : statusAt(merged.startsAt ?? '', merged.endsAt ?? ''),
      });
      touch(promotion);
      return respond(promotion);
    }
    return apiError(404, 'NOT_FOUND', 'Topilmadi');
  };

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    if (!url.pathname.startsWith('/admin/promotions') || typeof api.me !== 'object' || api.me === null) {
      return base(input, init);
    }
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    state.calls.push(`${method} ${url.pathname}${url.search}${body === undefined ? '' : ` ${JSON.stringify(body)}`}`);
    return handle(url, method, body);
  });
  return state;
}
