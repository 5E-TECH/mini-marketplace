import type { PromotionCard, PromotionsList } from '@/lib/api/types';
import { livePromotions, parsePromotionsParams, PROMOTION_SORTS, promotionsApiQuery, promotionsHref } from './view';

const NOW = Date.parse('2026-12-08T10:00:00.000Z');

const card = (id: number, overrides: Partial<PromotionCard> = {}): PromotionCard => ({
  id,
  name: `Aksiya ${id}`,
  description: null,
  badge: '−20%',
  type: 'PERCENT',
  value: 20,
  startsAt: '2026-11-26T19:00:00.000Z',
  endsAt: '2026-12-27T18:59:00.000Z',
  showTimer: true,
  showOnHome: true,
  productCount: 5,
  ...overrides,
});

const list = (active: PromotionCard[], upcoming: PromotionsList['upcoming'] = []): PromotionsList => ({
  active,
  upcoming,
  totals: { active: active.length, products: active.reduce((sum, item) => sum + item.productCount, 0) },
});

describe('livePromotions', () => {
  it('TC1: son — faol aksiyalar yig‘indisi', () => {
    const result = livePromotions(list([card(1, { productCount: 21 }), card(2, { productCount: 6 })]), NOW);
    expect(result.active.map((item) => item.id)).toEqual([1, 2]);
    expect(result.products).toBe(27);
  });

  it('muddati o‘tgani (API ~30 s hali «faol» qaytaradi) va mahsulotsizi — chiqmaydi, sonda yo‘q', () => {
    const result = livePromotions(
      list(
        [
          card(1, { endsAt: new Date(NOW - 1).toISOString(), productCount: 9 }),
          card(2, { productCount: 0 }),
          card(3, { productCount: 4 }),
        ],
        [card(4, { endsAt: new Date(NOW - 1).toISOString() }), card(5, { startsAt: '2026-12-20T00:00:00.000Z' })],
      ),
      NOW,
    );
    expect(result.active.map((item) => item.id)).toEqual([3]);
    expect(result.products).toBe(4);
    expect(result.upcoming.map((item) => item.id)).toEqual([5]);
  });
});

describe('parsePromotionsParams', () => {
  const active = [card(1), card(4)];

  it('standart saralash — chegirma bo‘yicha; «Ommabop» bu sahifada yo‘q', () => {
    expect(parsePromotionsParams({}, active)).toEqual({
      filters: { sort: 'discount' },
      page: 1,
      ended: false,
      scheduled: null,
    });
    expect(parsePromotionsParams({ sort: 'popular' }, active).filters.sort).toBe('discount');
    expect(parsePromotionsParams({ sort: 'cheap' }, active).filters.sort).toBe('cheap');
    expect(PROMOTION_SORTS).not.toContain('popular');
  });

  it('faol aksiya tanlanadi; tugagani yoki yo‘g‘i — hammasi va xabar', () => {
    expect(parsePromotionsParams({ promotion: '4', page: '2' }, active)).toEqual({
      filters: { sort: 'discount', promotion: 4 },
      page: 2,
      ended: false,
      scheduled: null,
    });
    expect(parsePromotionsParams({ promotion: '9' }, active)).toEqual({
      filters: { sort: 'discount' },
      page: 1,
      ended: true,
      scheduled: null,
    });
    // Rejalashtirilgan (bannerdagi oldindan qo'yilgan havola) — «tugagan» emas
    const soon = card(7, { startsAt: '2026-12-20T00:00:00.000Z' });
    expect(parsePromotionsParams({ promotion: '7' }, active, [soon])).toMatchObject({
      filters: { sort: 'discount' },
      ended: false,
      scheduled: soon,
    });
    // Noto'g'ri qiymat — e'tiborsiz (xabar ham yo'q)
    expect(parsePromotionsParams({ promotion: 'abc' }, active).ended).toBe(false);
  });

  it('katalog filtrlari (narx, mavjudlik, yangi) bu sahifada tashlanadi', () => {
    const { filters } = parsePromotionsParams(
      { priceFrom: '100000', inStock: '1', isNew: '1', promotion: '1' },
      active,
    );
    expect(filters).toEqual({ sort: 'discount', promotion: 1 });
  });
});

describe('promotionsApiQuery va promotionsHref', () => {
  it('API: faqat aksiyadagilar (`onSale`), tanlangan aksiya va saralash', () => {
    expect(promotionsApiQuery({ sort: 'discount' })).toMatchObject({ onSale: true, sort: 'discount' });
    expect(promotionsApiQuery({ sort: 'discount' })).not.toHaveProperty('promotion');
    expect(promotionsApiQuery({ sort: 'cheap', promotion: 4 })).toMatchObject({
      onSale: true,
      promotion: 4,
      sort: 'cheap',
    });
  });

  it('havola: standart saralash yozilmaydi — bosh sahifa va bannerdagi havola bilan bir xil', () => {
    expect(promotionsHref('/uz/promotions', { sort: 'discount' })).toBe('/uz/promotions');
    expect(promotionsHref('/uz/promotions', { sort: 'discount', promotion: 1 })).toBe('/uz/promotions?promotion=1');
    expect(promotionsHref('/ru/promotions', { sort: 'new', promotion: 1 })).toBe('/ru/promotions?promotion=1&sort=new');
  });
});
