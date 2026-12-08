import { describe, expect, it } from 'vitest';
import { blockState, InvalidBlockError, pickChart, pickRevenue } from './data';
import {
  formatMoney,
  formatNumber,
  formatPercent,
  fullDayLabel,
  hourRange,
  msUntilTashkentMidnight,
  orderTime,
  shortName,
  sinceLabel,
  tashkentDay,
} from './format';
import { ordersUrl } from './links';
import type { DashboardSummary } from '@/api/dashboard';

const NBSP = ' ';

describe('raqamlar', () => {
  it('minglik bo‘linmaydigan bo‘shliq bilan, katta tushum ham to‘liq (C2)', () => {
    expect(formatNumber(8_420_000)).toBe(`8${NBSP}420${NBSP}000`);
    expect(formatNumber(1_250_000_000)).toBe(`1${NBSP}250${NBSP}000${NBSP}000`);
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(Number.NaN)).toBe('0');
    expect(formatMoney(468_000)).toBe(`468${NBSP}000${NBSP}soʻm`);
  });

  it('foiz vergul bilan, ko‘rish yo‘q — «—»', () => {
    expect(formatPercent(3.7)).toBe('3,7%');
    expect(formatPercent(15)).toBe('15%');
    expect(formatPercent(null)).toBe('—');
  });
});

describe('sanalar (Toshkent)', () => {
  it('kun nomi: bugun, kecha, hafta kuni', () => {
    expect(fullDayLabel('2026-12-08', '2026-12-08')).toBe('Bugun, 8-dekabr');
    expect(fullDayLabel('2026-12-07', '2026-12-08')).toBe('Kecha, 7-dekabr');
    expect(fullDayLabel('2026-12-06', '2026-12-08')).toBe('Yakshanba, 6-dekabr');
    expect(fullDayLabel('2026-11-30', '2026-12-08')).toBe('Dushanba, 30-noyabr');
  });

  it('Toshkent kuni UTC kunidan farq qilsa ham to‘g‘ri (UTC 20:30 → Toshkentda ertasi)', () => {
    expect(tashkentDay(new Date('2026-12-07T20:30:00Z'))).toBe('2026-12-08');
    expect(orderTime('2026-12-07T20:30:00Z', '2026-12-08')).toBe('01:30');
    expect(orderTime('2026-12-07T05:00:00Z', '2026-12-08')).toBe('Kecha');
    expect(orderTime('2026-12-03T05:00:00Z', '2026-12-08')).toBe('3-dekabr');
    expect(sinceLabel('2026-12-08T05:15:00Z', '2026-12-08')).toBe('bugun 10:15');
  });

  it('Toshkent yarim tunigacha qolgan vaqt (UTC+5)', () => {
    expect(msUntilTashkentMidnight(Date.parse('2026-12-08T23:59:00+05:00'))).toBe(60_000);
    expect(msUntilTashkentMidnight(Date.parse('2026-12-07T19:30:00Z'))).toBe(23.5 * 3_600_000);
    expect(msUntilTashkentMidnight(Date.parse('2026-12-08T00:00:00+05:00'))).toBe(86_400_000);
  });

  it('soat oralig‘i', () => {
    expect(hourRange('09')).toBe('09:00–10:00');
    expect(hourRange('23')).toBe('23:00–00:00');
  });

  it('mijoz ismi qisqa', () => {
    expect(shortName('Dilnoza Rahimova')).toBe('Dilnoza R.');
    expect(shortName('  Aziz  ')).toBe('Aziz');
  });
});

describe('buyurtmalar ro‘yxati havolasi (ADM-09 bilan kelishuv)', () => {
  it('API filtri nomlari bilan', () => {
    expect(ordersUrl({ status: 'NEW' })).toBe('/orders?status=NEW');
    expect(ordersUrl({ from: '2026-12-08', to: '2026-12-08' })).toBe('/orders?from=2026-12-08&to=2026-12-08');
    expect(ordersUrl()).toBe('/orders');
  });
});

describe('blok holati', () => {
  const data = (key: '7d' | '30d', extra: Partial<Record<keyof DashboardSummary, unknown>> = {}) =>
    ({
      period: { key, days: 7, from: '2026-12-02', to: '2026-12-08' },
      revenue: { amount: 100, previous: 0 },
      orders: { count: 1, cancelled: 0, previous: 0 },
      chart: { unit: 'day', items: [{ key: '2026-12-08', label: 'Se', orders: 1, revenue: 100 }], peak: null },
      generatedAt: '2026-12-08T10:00:00.000Z',
      ...extra,
    }) as unknown as DashboardSummary;
  const matches = (period: string) => (value: DashboardSummary) => value.period.key === period;

  it('boshqa davr yuklanayotganda — oldingisi xira, xato bo‘lsa — xato', () => {
    const loading = blockState({ data: data('7d'), error: null, loading: true }, pickRevenue, matches('30d'));
    expect(loading).toMatchObject({ status: 'ready', pending: true });
    const failed = blockState({ data: data('7d'), error: new Error('x'), loading: false }, pickRevenue, matches('30d'));
    expect(failed.status).toBe('error');
    // davrga bog'liq bo'lmagan blok xatoda ham ishlaydi
    const independent = blockState({ data: data('7d'), error: new Error('x'), loading: false }, pickRevenue);
    expect(independent).toMatchObject({ status: 'ready', pending: false });
  });

  it('orqa fonda yangilash xato bersa raqamlar qoladi', () => {
    const state = blockState({ data: data('7d'), error: new Error('x'), loading: false }, pickRevenue, matches('7d'));
    expect(state).toMatchObject({ status: 'ready', value: { amount: 100 } });
  });

  it('javob qismi noto‘g‘ri — faqat shu blok xato', () => {
    const broken = data('7d', { chart: { items: [{ key: 'x', orders: 'ko‘p' }] } });
    const chart = blockState({ data: broken, error: null, loading: false }, pickChart);
    expect(chart.status === 'error' && chart.error).toBeInstanceOf(InvalidBlockError);
    expect(blockState({ data: broken, error: null, loading: false }, pickRevenue).status).toBe('ready');
  });
});
