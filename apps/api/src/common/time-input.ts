import { z } from 'zod';
import { fromTashkentTime } from './time.js';

export const isRealMoment = (value: string) => {
  try {
    fromTashkentTime(value);
    return true;
  } catch {
    return false;
  }
};

/** Admin formasidagi sana-vaqt — Toshkent vaqti: «2026-12-31T23:59» (bazaga UTC bo'lib yoziladi) */
export const localDateTime = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Sana-vaqt YYYY-MM-DDTHH:mm ko‘rinishida (Toshkent vaqti)')
  .refine(isRealMoment, "Bunday sana-vaqt yo'q");
