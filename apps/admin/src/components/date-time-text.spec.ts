import { describe, expect, it } from 'vitest';
import { settledDateTime, typedDateTime, unreadableDateTime } from './date-time-text';

describe('a3-05: yozib kiritilgan sana-vaqt (aksiya va banner bir xil)', () => {
  it('vergulli va vergulsiz ko‘rinish tushuniladi, boshqasi — yo‘q', () => {
    expect(unreadableDateTime('31.12.2026, 23:59')).toBe(false);
    expect(unreadableDateTime('31.12.2026 23:59')).toBe(false);
    expect(unreadableDateTime('  ')).toBe(false);
    expect(unreadableDateTime('31/12/2026 23:59')).toBe(true);
    expect(unreadableDateTime('31.12.2026')).toBe(true);
    expect(unreadableDateTime('32.12.2026, 23:59')).toBe(true);
  });

  it('maydondan chiqilganda: tushunilmagan matn — forma qiymati; to‘g‘rilansa yoki o‘chirilsa — qiymat ham', () => {
    expect(typedDateTime('31/12/2026 23:59', null)).toEqual({ value: '31/12/2026 23:59' });
    expect(typedDateTime('31/12/2026 23:59', '2026-11-30T23:59')).toEqual({ value: '31/12/2026 23:59' });
    expect(typedDateTime('31/12/2026 23:59', '31/12/2026 23:59')).toBeUndefined();
    // To'g'ri matn — antd o'zi yozadi
    expect(typedDateTime('31.12.2026, 23:59', null)).toBeUndefined();
    expect(typedDateTime('31.12.2026, 23:59', '2026-11-30T23:59')).toBeUndefined();
    // Oldin tushunilmagan matn turgan bo'lsa
    expect(typedDateTime('31.12.2026 23:59', '31/12/2026')).toEqual({ value: '2026-12-31T23:59' });
    expect(typedDateTime('', '31/12/2026')).toEqual({ value: null });
  });

  it('a3-rv-R1: matn o‘chirilsa (Ctrl+A, Backspace) — sana yo‘q («Darhol» / «Muddatsiz»), eski sana qolmaydi', () => {
    expect(typedDateTime('', '2026-11-30T23:59')).toEqual({ value: null });
    expect(typedDateTime('   ', '2026-11-30T23:59')).toEqual({ value: null });
    // Allaqachon bo'sh (banner — `null`, aksiya — `''`): o'zgartirish kerak emas
    expect(typedDateTime('', null)).toBeUndefined();
    expect(typedDateTime('', '')).toBeUndefined();
  });

  it('forma qiymati: sana, bo‘sh yoki tushunilmagan matn', () => {
    expect(settledDateTime('2026-12-31T23:59')).toBe('2026-12-31T23:59');
    expect(settledDateTime(null)).toBeNull();
    expect(settledDateTime('')).toBeNull();
    expect(settledDateTime('31/12/2026')).toBeUndefined();
  });
});
