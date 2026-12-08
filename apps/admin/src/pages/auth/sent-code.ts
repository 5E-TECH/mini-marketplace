/**
 * Tiklash kodi qaysi loginga yuborilgani — shu varaqning sessionStorage'ida, kod amal qilguncha.
 * Telefon brauzeri varaqni (Telegram'ga o'tilganda) yopib qayta yuklasa, sahifa shu login uchun kod kiritish
 * qadamida ochiladi; 1-qadamda «Kod yuborish» 429 bersa ham yuborilgan kodga qaytiladi — yangi kod so'ralib,
 * Telegram'dagisi bekor bo'lmaydi.
 */
const KEY = 'nafis.admin.reset-code';

export interface SentCode {
  /** Normallashgan login */
  login: string;
  /** Kod amal qiladigan vaqt (ms) */
  until: number;
  /** «Qayta yuborish» shu vaqtdan keyin (ms) */
  resendUntil: number;
}

/** Yuborilgan va hali amal qiladigan kod yoki `null` (yo'q, muddati o'tgan, xotira ishlamaydi) */
export function readSentCode(now = Date.now()): SentCode | null {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (parsed && typeof parsed === 'object') {
      const { login, until, resendUntil } = parsed as Partial<Record<keyof SentCode, unknown>>;
      if (typeof login === 'string' && typeof until === 'number' && until > now) {
        return { login, until, resendUntil: typeof resendUntil === 'number' ? resendUntil : 0 };
      }
    }
  } catch {
    // Buzilgan yozuv yoki xotira yopiq — eslanmaydi
  }
  return null;
}

/** Kod yuborildi yoki `null` — kod ishlatildi / endi ishlamaydi */
export function rememberSentCode(sent: SentCode | null): void {
  try {
    if (sent) sessionStorage.setItem(KEY, JSON.stringify(sent));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Xotira yopiq (maxfiy rejim) — faqat qayta yuklanganda eslanmaydi
  }
}

/** Shu login uchun kod yuborilgan va hali amal qiladimi (`login` — yozilganicha) */
export const isCodeSentFor = (sent: SentCode | null, normalizedLogin: string, now = Date.now()) =>
  sent !== null && sent.login === normalizedLogin && sent.until > now;
