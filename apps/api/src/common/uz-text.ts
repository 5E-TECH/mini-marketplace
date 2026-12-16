import { z } from 'zod';

const OKINA = 'ʻ'; // U+02BB — oʻ, gʻ
const TUTUQ = 'ʼ'; // U+02BC — maʼlumot, eʼlon
/** Almashtiriladigan belgilar: ASCII apostrof, chap va oʻng bitta tirnoq (‘ ’) */
const APOSTROPHES = new Set(["'", '‘', '’']);
/** Apostrofdan keyin shu qoʻshimcha kelsa — inglizcha: can't, it's, we're */
const ENGLISH_SUFFIX = /^(s|t|re|ve|ll|d|m)$/i;

const isLetter = (char: string | undefined) => char !== undefined && /^[A-Za-z]$/.test(char);
const isWordChar = (char: string | undefined) => char !== undefined && /^[A-Za-zʻʼ]$/.test(char);

/**
 * Oʻzbekcha matndagi apostrofni admin panel va sayt bilan bir xil harf-belgiga keltiradi:
 * «o'» / «g'» (va «o‘») → «oʻ» / «gʻ» (U+02BB), boshqa ikki harf orasidagi tutuq belgisi → «ʼ» (U+02BC, «maʼlumot»).
 * Inglizcha qisqartmalar (can't, it's), tirnoq vazifasidagi apostrof ('uz') va raqam/«_» bilan boshlangan
 * kod boʻlaklari oʻzgarmaydi. Idempotent. `uz-apostrophes.mjs` skripti manba kodga aynan shu qoidani qoʻllaydi.
 */
export function uzApostrophes(text: string): string {
  // UTF-16 birliklari: faqat lotin harflari va apostrof koʻriladi, qolgan belgilar (emoji ham) oʻzgarmay qaytadi
  const chars = text.split('');
  for (let i = 1; i < chars.length - 1; i++) {
    if (!APOSTROPHES.has(chars[i]) || !isLetter(chars[i - 1]) || !isLetter(chars[i + 1])) continue;
    let start = i - 1;
    while (start > 0 && isWordChar(chars[start - 1])) start--;
    if (start > 0 && /^[0-9_$]$/.test(chars[start - 1])) continue;
    let end = i + 1;
    while (end < chars.length && isLetter(chars[end])) end++;
    const before = chars.slice(start, i).join('');
    const english = ENGLISH_SUFFIX.test(chars.slice(i + 1, end).join(''));
    if (/[oOgG]$/.test(before)) {
      // «oʻt», «toʻq» — qisqa soʻz; «blog's», «Hugo's» — inglizcha egalik
      if (!english || before.length < 3) chars[i] = OKINA;
    } else if (!english) {
      chars[i] = TUTUQ;
    }
  }
  return chars.join('');
}

const zodUz = z.locales.uz().localeError;

/**
 * Zod'ning oʻzbekcha xabarlari («Noto‘g‘ri variant…», «…bo‘lishi kerak», «Noma’lum kalit») — ʻ va ʼ bilan,
 * API'ning qolgan matnlari kabi. Sxemadagi oʻz xabarlarimizga (`.max(…, 'Koʻpi bilan…')`) tegmaydi.
 */
export const uzLocaleError: z.core.$ZodErrorMap = (issue) => {
  const result = zodUz(issue);
  if (typeof result === 'string') return uzApostrophes(result);
  return result ? { ...result, message: uzApostrophes(result.message) } : result;
};
