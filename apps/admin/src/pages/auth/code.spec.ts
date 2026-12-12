import { describe, expect, it } from 'vitest';
import { emptyCode, extractCode, fillCode } from './code';
import { formatCountdown } from './useCountdown';

describe('Telegram kodi', () => {
  it('nusxadan kod: oddiy, bo‘shliq/chiziqcha bilan, botning butun xabari', () => {
    expect(extractCode('482120')).toBe('482120');
    expect(extractCode(' 482 120 ')).toBe('482120');
    expect(extractCode('482-120')).toBe('482120');
    expect(extractCode('Tarvuz market admin: parolni tiklash kodi — 482120\nKod 10 daqiqa amal qiladi.')).toBe(
      '482120',
    );
    expect(extractCode('48')).toBe('48');
    expect(extractCode('kod yo‘q')).toBe('');
  });

  it('to‘liq kod qaysi katakka qo‘yilmasin — boshidan; qisqasi — shu katakdan', () => {
    expect(fillCode(emptyCode(), 3, '482120')).toEqual({ code: ['4', '8', '2', '1', '2', '0'], focus: 5 });
    expect(fillCode(['4', '8', '', '', '', ''], 2, '21')).toEqual({ code: ['4', '8', '2', '1', '', ''], focus: 4 });
    expect(fillCode(emptyCode(), 4, '1234')).toEqual({ code: ['', '', '', '', '1', '2'], focus: 5 });
  });

  it('sanoq ko‘rinishi', () => {
    expect(formatCountdown(45)).toBe('0:45');
    expect(formatCountdown(900)).toBe('15:00');
    expect(formatCountdown(899)).toBe('14:59');
    expect(formatCountdown(0)).toBe('0:00');
  });
});
