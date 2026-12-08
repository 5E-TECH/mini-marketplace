import { describe, expect, it } from 'vitest';
import { loginPath, parseLoss, safeNextPath } from './redirect';

const at = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

describe('loginPath', () => {
  it('qaytiladigan sahifa va sabab bilan', () => {
    expect(loginPath(at('/orders'))).toBe('/login?next=%2Forders');
    expect(loginPath(at('/orders', '?status=NEW'), 'expired')).toBe(
      '/login?next=%2Forders%3Fstatus%3DNEW&reason=expired',
    );
    expect(loginPath(at('/'))).toBe('/login');
    expect(loginPath(at('/'), 'signed-out')).toBe('/login?reason=signed-out');
  });
});

describe('safeNextPath', () => {
  it('faqat ilova ichidagi yo‘l', () => {
    expect(safeNextPath('/orders?status=NEW')).toBe('/orders?status=NEW');
    expect(safeNextPath(null)).toBe('/');
    expect(safeNextPath('https://evil.uz')).toBe('/');
    expect(safeNextPath('//evil.uz')).toBe('/');
    expect(safeNextPath('/\\evil.uz')).toBe('/');
    expect(safeNextPath('/login?next=/x')).toBe('/');
  });

  it('brauzer tashlab yuboradigan belgilar bilan aylanib o‘tib bo‘lmaydi (?next=/%09/evil.uz)', () => {
    expect(safeNextPath('/\t/evil.uz')).toBe('/');
    expect(safeNextPath('/\n/evil.uz')).toBe('/');
    expect(safeNextPath('/\r\n/evil.uz')).toBe('/');
    expect(safeNextPath('/\t\\evil.uz')).toBe('/');
  });

  it('nuqtali segmentlar `//evil.uz` ga aylanmaydi', () => {
    expect(safeNextPath('/.//evil.uz')).toBe('/');
    expect(safeNextPath('/..//evil.uz')).toBe('/');
    expect(safeNextPath('/%2e//evil.uz')).toBe('/');
    expect(safeNextPath('/orders/../settings')).toBe('/settings');
  });

  it('yo‘l, so‘rov va # saqlanadi', () => {
    expect(safeNextPath('/orders/12?tab=ru#izoh')).toBe('/orders/12?tab=ru#izoh');
    expect(safeNextPath('/settings/log')).toBe('/settings/log');
  });
});

describe('parseLoss', () => {
  it('faqat ma’lum sabablar', () => {
    expect(parseLoss('expired')).toBe('expired');
    expect(parseLoss('signed-out')).toBe('signed-out');
    expect(parseLoss('boshqa')).toBeUndefined();
  });
});
