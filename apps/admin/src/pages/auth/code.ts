/** Telegram kodi: 6 ta raqam (apps/api: `resetVerifySchema`) */
export const CODE_LENGTH = 6;

export const emptyCode = (): string[] => Array.from({ length: CODE_LENGTH }, () => '');

/**
 * Nusxadan qo'yilgan matndagi kod: «482120», «482 120», «482-120» yoki botning butun xabari
 * («…tiklash kodi — 482120\nKod 10 daqiqa amal qiladi») — boshqa sonlar (10 daqiqa) aralashmaydi.
 */
export function extractCode(text: string): string {
  const exact = /(?<!\d)\d{6}(?!\d)/.exec(text);
  if (exact) return exact[0];
  const spaced = /(?<!\d)\d(?:[\s-]?\d){5}(?!\d)/.exec(text);
  if (spaced) return spaced[0].replace(/\D/g, '');
  return text.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

/**
 * Raqamlarni kataklarga yozadi: to'liq kod (6 raqam) qaysi katakka qo'yilmasin — boshidan,
 * qisqasi — shu katakdan boshlab. `focus` — keyingi bo'sh katak (yoki oxirgisi).
 */
export function fillCode(current: readonly string[], index: number, digits: string): { code: string[]; focus: number } {
  const code = [...current];
  const start = digits.length >= CODE_LENGTH ? 0 : index;
  const chars = digits.slice(0, CODE_LENGTH - start).split('');
  chars.forEach((digit, offset) => {
    code[start + offset] = digit;
  });
  return { code, focus: Math.min(start + chars.length, CODE_LENGTH - 1) };
}
