import { describe, expect, it } from 'vitest';
import { passwordAccepted, passwordRules, passwordTooLong, repeatMismatch } from './password-rules';

const met = (password: string, repeat?: string) =>
  Object.fromEntries(passwordRules(password, repeat).map((rule) => [rule.key, rule.met]));

describe('parol talablari (API bilan bir xil)', () => {
  it('7 belgi — uzunlik bajarilmagan; 8 — bajarilgan', () => {
    expect(met('nafis26')).toEqual({ length: false, letterAndDigit: true });
    expect(met('nafis026')).toEqual({ length: true, letterAndDigit: true });
  });

  it('raqamsiz yoki harfsiz — «Harf va raqam bor» bajarilmagan; kirill/lotin harfi ham harf', () => {
    expect(met('nafiskuzgi').letterAndDigit).toBe(false);
    expect(met('12345678').letterAndDigit).toBe(false);
    expect(met('парол2026').letterAndDigit).toBe(true);
    expect(met('oʻzbek2026').letterAndDigit).toBe(true);
  });

  it('takror berilsa — «Ikkala parol bir xil» qatori; bo‘sh parol mos deb hisoblanmaydi', () => {
    expect(met('nafis2026', 'nafis2026').match).toBe(true);
    expect(met('nafis2026', 'nafis2027').match).toBe(false);
    expect(met('', '').match).toBe(false);
  });

  it('saqlash faqat hamma talab bajarilsa va 128 belgidan oshmasa', () => {
    expect(passwordAccepted('nafis2026', 'nafis2026')).toBe(true);
    expect(passwordAccepted('nafis2026', 'nafis2025')).toBe(false);
    const long = `a1${'x'.repeat(127)}`;
    expect(passwordTooLong(long)).toBe(true);
    expect(passwordAccepted(long, long)).toBe(false);
  });

  it('«mos emas» — faqat farq aniq bo‘lganda (hali yozilayotgan boshlanish emas)', () => {
    expect(repeatMismatch('nafis2026', '')).toBe(false);
    expect(repeatMismatch('nafis2026', 'naf')).toBe(false);
    expect(repeatMismatch('nafis2026', 'nafx')).toBe(true);
    expect(repeatMismatch('nafis2026', 'nafis20267')).toBe(true);
    expect(repeatMismatch('nafis2026', 'nafis2026')).toBe(false);
  });
});
