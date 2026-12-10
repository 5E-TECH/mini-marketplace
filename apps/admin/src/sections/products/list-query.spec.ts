import { beforeEach, describe, expect, it } from 'vitest';
import { newPromotionPath, parsePromotionProducts } from '@/sections/promotions/new-promotion-link';
import {
  extraFilterCount,
  parseListState,
  productsListPath,
  rememberListSearch,
  toApiFilter,
  toSearchParams,
} from './list-query';

const parse = (search: string) => parseListState(new URLSearchParams(search));

describe('ro‘yxat holati URL’da (TC7)', () => {
  beforeEach(() => sessionStorage.clear());

  it('hamma filtrlar URL ↔ holat ↔ API filtri', () => {
    const state = parse('?q=futbolka&status=draft&category=6&stock=low&sale=1&sort=price_asc&page=2&size=50');
    expect(state).toEqual({
      q: 'futbolka',
      status: 'DRAFT',
      categoryId: 6,
      stock: 'low',
      onSale: true,
      sort: 'price_asc',
      page: 2,
      pageSize: 50,
    });
    expect(toSearchParams(state).toString()).toBe(
      'q=futbolka&status=draft&category=6&stock=low&sale=1&sort=price_asc&page=2&size=50',
    );
    // Excel ham ro'yxat ham shu filtr bilan; sahifa Excel'ga ketmaydi
    expect(toApiFilter(state)).toEqual({
      q: 'futbolka',
      status: 'DRAFT',
      categoryId: 6,
      stock: 'low',
      onSale: true,
      sort: 'price_asc',
    });
    expect(extraFilterCount(state)).toBe(4);
  });

  it('standart qiymatlar URL’ga yozilmaydi', () => {
    expect(toSearchParams(parse('')).toString()).toBe('');
    expect(parse('')).toMatchObject({ q: '', page: 1, pageSize: 20, sort: 'updated', onSale: false });
  });

  it('noto‘g‘ri qiymatlar e’tiborsiz (API 400 qaytarmasin)', () => {
    expect(parse('?status=DELETED&category=-3&stock=many&sort=random&page=0&size=1000&sale=yes')).toEqual({
      q: '',
      status: undefined,
      categoryId: undefined,
      stock: undefined,
      onSale: false,
      sort: 'updated',
      page: 1,
      pageSize: 20,
    });
    expect(parse(`?q=${'a'.repeat(150)}`).q).toHaveLength(100);
    // Qo'lda yozilgan ulkan sahifa (telefonda 1…page ro'yxati qurilmasin)
    expect(parse('?page=999999999').page).toBe(10_000);
    expect(toApiFilter(parse('?q=%20%20')).q).toBeUndefined();
  });

  it('ro‘yxatga qaytish manzili — oxirgi filtr va sahifa bilan', () => {
    expect(productsListPath()).toBe('/products');
    rememberListSearch('?status=draft&page=2');
    expect(productsListPath()).toBe('/products?status=draft&page=2');
    rememberListSearch('');
    expect(productsListPath()).toBe('/products');
  });
});

describe('«Chegirma berish» → aksiya formasi (TC4)', () => {
  it('kelishuv: /promotions/new?products=1,2,3', () => {
    const path = newPromotionPath([12, 15, 31]);
    expect(path).toBe('/promotions/new?products=12,15,31');
    expect(parsePromotionProducts(new URL(path, 'http://x').searchParams)).toEqual([12, 15, 31]);
  });

  it('takror va noto‘g‘ri qiymatlar tashlanadi', () => {
    expect(parsePromotionProducts(new URLSearchParams('products=3,3,abc,-1,0,7'))).toEqual([3, 7]);
    expect(parsePromotionProducts(new URLSearchParams(''))).toEqual([]);
  });
});
