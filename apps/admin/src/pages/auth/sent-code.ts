/**
 * Tiklash kodi qaysi loginga yuborilgani — shu varaqning sessionStorage'ida, kod amal qilguncha.
 * Telefon brauzeri varaqni (Telegram'ga o'tilganda) yopib qayta yuklasa ham 1-qadamda «Kod yuborish» 429 bersa
 * yuborilgan kodni kiritishga o'tiladi — yangi kod so'ralib, Telegram'dagisi bekor bo'lmaydi.
 */
const KEY = 'nafis.admin.reset-code';

/** Kod yuborilgan login (normallashgan) yoki `null` (yo'q, muddati o'tgan, xotira ishlamaydi) */
export function readSentFor(): string | null {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (parsed && typeof parsed === 'object') {
      const { login, until } = parsed as { login?: unknown; until?: unknown };
      if (typeof login === 'string' && typeof until === 'number' && until > Date.now()) return login;
    }
  } catch {
    // Buzilgan yozuv yoki xotira yopiq — eslanmaydi
  }
  return null;
}

/** Kod yuborildi (`ttlSeconds` amal qiladi) yoki `null` — kod ishlatildi */
export function rememberSentFor(login: string | null, ttlSeconds = 0): void {
  try {
    if (login) sessionStorage.setItem(KEY, JSON.stringify({ login, until: Date.now() + ttlSeconds * 1000 }));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Xotira yopiq (maxfiy rejim) — faqat qayta yuklanganda eslanmaydi
  }
}
