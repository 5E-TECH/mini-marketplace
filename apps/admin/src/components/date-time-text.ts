import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';

dayjs.extend(customParseFormat);

/**
 * Admin paneldagi sana-vaqt maydonlari (aksiya, banner) bir xil: ko'rinishi «31.12.2026, 23:59» (maket), yozib
 * kiritilganda vergulli ham, vergulsiz ham qabul qilinadi. Birinchisi — ko'rinish (antd `format` ro'yxati:
 * qolganlari faqat yozilgan matnni o'qish uchun).
 */
export const DATE_TIME_FORMATS = ['DD.MM.YYYY, HH:mm', 'DD.MM.YYYY HH:mm'];

/** Yozilgan matn tushunilmadi (maydon ostidagi xato) */
export const DATE_TIME_FORMAT_ERROR = 'Sana va vaqtni «31.12.2026, 23:59» koʻrinishida kiriting';

/** Yozilgan matn bo'sh emas va hech bir ko'rinishga mos kelmaydi */
export function unreadableDateTime(text: string): boolean {
  const trimmed = text.trim();
  return trimmed !== '' && !DATE_TIME_FORMATS.some((format) => dayjs(trimmed, format, true).isValid());
}

/** Forma qiymati (Toshkent vaqti) — «2026-12-31T23:59» */
const VALUE_FORMAT = 'YYYY-MM-DDTHH:mm';
const VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Forma qiymati: to'g'ri sana-vaqt, bo'sh (`null`) yoki `undefined` — tushunilmagan yozilgan matn */
export function settledDateTime(value: string | null | undefined): string | null | undefined {
  if (!value) return null;
  return VALUE_PATTERN.test(value) ? value : undefined;
}

/**
 * Kompyuterdagi tanlagichdan chiqilganda (blur): tushunilmagan matn antd'da jimgina o'chib, eski qiymat (masalan,
 * «Muddatsiz») qolardi — banner tugash vaqtisiz saqlanardi. Endi forma qiymati shu matn bo'ladi (maydon tekshiruvi
 * {@link DATE_TIME_FORMAT_ERROR} ni ko'rsatadi, saqlanmaydi). Keyin matn to'g'rilansa yoki o'chirilsa — qiymat ham.
 * Matn o'chirilsa (Ctrl+A, Backspace — «×» emas) — sana yo'q: antd bo'sh matnda qiymatni o'zgartirmaydi, maydon
 * bo'sh («Muddatsiz»/«Darhol») ko'rinib, forma esa eski sanani saqlab qolardi (a3-rv-R1).
 * Qaytadi: formaga yoziladigan yangi qiymat yoki `undefined` — o'zgartirish kerak emas (antd o'zi yozadi).
 */
export function typedDateTime(text: string, value: string | null | undefined): { value: string | null } | undefined {
  const trimmed = text.trim();
  if (unreadableDateTime(trimmed)) return trimmed === value ? undefined : { value: trimmed };
  if (!trimmed) return value ? { value: null } : undefined;
  if (settledDateTime(value) !== undefined) return undefined;
  // Oldin tushunilmagan matn turgan edi: endi to'g'ri
  return { value: dayjs(trimmed, DATE_TIME_FORMATS, true).format(VALUE_FORMAT) };
}
