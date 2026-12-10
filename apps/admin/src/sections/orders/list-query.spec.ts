import { describe, expect, it } from 'vitest';
import { ordersUrl } from '@/sections/dashboard/links';
import { hasFilters, isDay, MAX_PAGE, parseListState, toApiFilter, toSearchParams } from './list-query';

const parse = (query: string) => parseListState(new URLSearchParams(query));

describe('buyurtmalar ro‘yxati: URL ↔ filtr', () => {
  it('dashboard havolalari (ordersUrl) o‘sha filtr bilan o‘qiladi', () => {
    const state = parse(ordersUrl({ status: 'NEW', from: '2026-12-01', to: '2026-12-08' }).split('?')[1]!);
    expect(toApiFilter(state)).toEqual({
      status: 'NEW',
      from: '2026-12-01',
      to: '2026-12-08',
      source: undefined,
      utmSource: undefined,
      q: undefined,
    });
  });

  it('to‘liq holat: URL → holat → URL bir xil', () => {
    const query =
      'status=SHIPPED&from=2026-11-01&to=2026-11-30&source=ORDER_PAGE&utmSource=instagram&q=4567&page=3&size=50';
    expect(toSearchParams(parse(query)).toString()).toBe(query);
  });

  it('noto‘g‘ri qiymatlar tushib qoladi, kichik harf — qabul, «dan» > «gacha» — almashadi', () => {
    const state = parse('status=new&source=web&from=2026-02-30&to=2026-13-01&page=0&size=33&utmSource=%20%20');
    expect(state).toMatchObject({ status: 'NEW', source: undefined, from: undefined, to: undefined, page: 1 });
    expect(state.pageSize).toBe(20);
    expect(state.utmSource).toBeUndefined();
    expect(parse('from=2026-12-08&to=2026-12-01')).toMatchObject({ from: '2026-12-01', to: '2026-12-08' });
    expect(parse('page=999999999').page).toBe(MAX_PAGE);
  });

  it('standart qiymatlar URL’ga yozilmaydi; holat tabi «filtr» hisoblanmaydi', () => {
    const state = parse('status=NEW&page=1&size=20&q=%20%20');
    expect(toSearchParams(state).toString()).toBe('status=NEW');
    expect(hasFilters(state)).toBe(false);
    expect(hasFilters(parse('utmSource=direct'))).toBe(true);
  });

  it('isDay: haqiqiy kalendar kuni', () => {
    expect(isDay('2026-12-08')).toBe(true);
    expect(isDay('2028-02-29')).toBe(true);
    expect(isDay('2026-02-29')).toBe(false);
    expect(isDay('2026-1-08')).toBe(false);
    expect(isDay(null)).toBe(false);
  });
});
