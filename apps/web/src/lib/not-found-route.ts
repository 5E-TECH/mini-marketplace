import { LOCALES, type Locale } from '@/i18n/config';
import { buildApiUrl } from '@/lib/api/client';
import { forwardedIpHeaders } from '@/lib/api/client-ip';
import { isThankYouToken } from '@/lib/api/orders';
import { isPageSlug } from '@/lib/api/site';

/**
 * Mos yo'li yo'q manzil 404 i (`app/global-not-found.tsx`): to'liq server render — sarlavha, qidiruv, aksiyalar,
 * footer HTML ning o'zida (JavaScript'siz ham), HTTP 404. `next.config.ts` dagi afterFiles va proxy shu yerga
 * yo'naltiradi.
 */
export const NOT_FOUND_ROUTE = '/_not-found';

/**
 * Manzilni ochib (decode) bo'ladimi. Kesilgan yoki buzuq havola (`/uz/page/%E0%A4%A`, `/uz/product/%`): Next slug'ni
 * ocha olmay sayt qobig'isiz xom «Internal Server Error» (500, text/plain) beradi — proxy bunday manzilni 404 ga
 * yuboradi. So'rov satri (`?q=%E0`) bu yerda tekshirilmaydi — u sahifani yiqitmaydi.
 */
export function isDecodablePath(pathname: string): boolean {
  try {
    decodeURIComponent(pathname);
    return true;
  } catch {
    return false;
  }
}

/** Yo'l bo'lagi (Next sahifaga beradigan parametr); ochib bo'lmasa — null */
function decodeSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/**
 * Slug'li sahifalar (`notFound()` chaqiradiganlar) va slug tekshiriladigan API manzili. Reklama buyurtma sahifasi
 * (`/uz/order/<slug>`) bu yerda emas: hujjat so'rovida uning ma'lumotini proxy to'liq oladi (`order-page/handoff.ts`).
 */
const SLUG_PAGES = {
  product: '/catalog/products',
  catalog: '/catalog/categories',
  page: '/site/pages',
} as const;

type SlugPage = keyof typeof SLUG_PAGES;

/** `/{til}/{tur}/<slug>` — aynan bitta slug (`/uz/catalog/kiyim/x`, `/uz/catalog` emas) */
const SLUG_PAGE_PATH = new RegExp(`^/(${LOCALES.join('|')})/(${Object.keys(SLUG_PAGES).join('|')})/([^/]+)$`);
/** Savatdan keyingi rahmat sahifasi: `/{til}/cart/thank-you/<token>` */
const THANK_YOU_PATH = new RegExp(`^/(?:${LOCALES.join('|')})/cart/thank-you/([^/]+)$`);

/**
 * Boshqaruv belgisi (`%00` — NUL, `%0A` — yangi qator…) bor slug bazada bo'lmaydi (slug faqat `a-z0-9-`): API ga
 * so'ralmaydi. NUL'li slug API ni 500 ga yiqitardi (PostgreSQL uni matnda qabul qilmaydi) — proxy buni «noma'lum» deb
 * sahifaga o'tkazar, JavaScript'siz bo'sh 404 tanasi chiqardi (werr-new-01).
 */
const CONTROL_CHAR = /\p{Cc}/u;

/** Bor deb topilgan sahifa shuncha vaqt qayta tekshirilmaydi, ms (reklamadagi bitta mahsulotga ming tashrif — 1 so'rov) */
export const SLUG_FOUND_TTL_MS = 5 * 60_000;
/** Tekshirib bo'lmadi (API xatosi, sekin, 429) — sahifaning o'zi hal qiladi; shu vaqt qayta urinilmaydi, ms */
export const SLUG_UNKNOWN_TTL_MS = 60_000;
/** Tekshiruvga ko'pi bilan shuncha kutiladi, ms: oddiy javob 50–300 ms, sekin API sahifani uzoq kutdirmaydi */
export const SLUG_CHECK_TIMEOUT_MS = 800;
/** Eslab qolinadigan eng ko'p slug: bot minglab manzilni aylansa ham xotira o'smaydi */
const MAX_REMEMBERED = 2_000;
/** Kalitning eng uzun bo'yi — uzunrog'i eslab qolinmaydi */
const MAX_KEY_LENGTH = 256;

type Check = 'found' | 'missing' | 'unknown';

/** kalit → qachongacha tekshirilmaydi (ms). Faqat «bor» va «tekshirib bo'lmadi» — «yo'q» eslab qolinmaydi */
const remembered = new Map<string, number>();
/** Ayni paytda ketayotgan tekshiruvlar: bir vaqtda kelgan tashriflar bitta so'rovni kutadi */
const pending = new Map<string, Promise<Check>>();

function remember(key: string, ttl: number) {
  if (key.length > MAX_KEY_LENGTH) return;
  remembered.delete(key);
  if (remembered.size >= MAX_REMEMBERED) {
    const oldest = remembered.keys().next().value;
    if (oldest !== undefined) remembered.delete(oldest);
  }
  remembered.set(key, Date.now() + ttl);
}

/**
 * Slug API da bormi — sahifa so'raydigan manzilning o'zi (bir xil 404/400 qoidasi — `isMissingError`). Eski slug
 * (301) — bor: sahifa yangi manzilga yo'naltiradi. Boshqa javob (5xx, 429, tarmoq, vaqt tugadi) — noma'lum.
 */
async function lookup(kind: SlugPage, slug: string, locale: Locale, request: Headers): Promise<Check> {
  try {
    const response = await fetch(buildApiUrl(`${SLUG_PAGES[kind]}/${encodeURIComponent(slug)}`, undefined, locale), {
      headers: { Accept: 'application/json', ...forwardedIpHeaders(request) },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(SLUG_CHECK_TIMEOUT_MS),
    });
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 404 || response.status === 400) return 'missing';
    return response.status < 400 ? 'found' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Hujjat so'rovi (birinchi ochilish, yangilash, JavaScript'siz brauzer, bot) bo'yicha slug'li sahifa yo'qmi.
 *
 * Sahifa o'zi `notFound()` chaqirsa, Next 404 kodini beradi, lekin HTML tanasi bo'sh qoladi (`__next_error__`):
 * 404 mazmuni faqat brauzerda JavaScript bilan chiziladi — JavaScript'siz oq ekran. Shuning uchun proxy hujjat
 * so'rovida slug'ni avval tekshiradi va yo'q bo'lsa global 404 ga (`NOT_FOUND_ROUTE`) yuboradi: sayt qobig'i, qidiruv
 * va aksiyalar HTML da, HTTP 404. Sayt ichidagi o'tishlar (RSC so'rovlari) tekshirilmaydi — u yerda 404 ni brauzer
 * chizadi.
 *
 * Arzon: «bor» natija 5 daqiqa eslab qolinadi (reklamadan kelgan mijozlar sahifasi kutmaydi), yo'q slug'da esa sahifa
 * umuman chizilmaydi — global 404 qobig'i keshdan. «Yo'q» eslab qolinmaydi: endi nashr qilingan mahsulot darhol ochiladi.
 * Tekshirib bo'lmasa (API ishlamaydi yoki sekin) — sahifaning o'zi hal qiladi (xato sahifasi yoki `notFound()`).
 *
 * Rahmat sahifasi (`/uz/cart/thank-you/<token>`) — faqat token ko'rinishi (UUID, sahifadagi `isThankYouToken`), API ga
 * so'rovsiz: `GET /orders/thank-you/:token` birinchi ochilishni belgilaydi (Purchase bir marta) va IP bo'yicha
 * cheklangan. Ko'rinishi to'g'ri, lekin topilmagan token — sahifaning o'zi (`notFound()`).
 */
export async function isMissingSlugPage(pathname: string, request: Headers): Promise<boolean> {
  const thankYou = THANK_YOU_PATH.exec(pathname);
  if (thankYou) return !isThankYouToken(decodeSegment(thankYou[1] ?? '') ?? '');

  const match = SLUG_PAGE_PATH.exec(pathname);
  if (!match) return false;
  const [, locale, kind, raw] = match as unknown as [string, Locale, SlugPage, string];
  const slug = decodeSegment(raw);
  if (slug === null || CONTROL_CHAR.test(slug)) return true;
  // Statik sahifa noto'g'ri ko'rinishdagi slug'ni API ga so'ramay 404 qiladi (`page/[slug]`) — bu yerda ham
  if (kind === 'page' && !isPageSlug(slug)) return true;

  const key = `${kind}:${slug}`;
  const until = remembered.get(key);
  if (until !== undefined) {
    if (until > Date.now()) return false;
    remembered.delete(key);
  }
  let check = pending.get(key);
  if (!check) {
    check = lookup(kind, slug, locale, request).finally(() => pending.delete(key));
    pending.set(key, check);
  }
  const result = await check;
  if (result === 'found') remember(key, SLUG_FOUND_TTL_MS);
  else if (result === 'unknown') remember(key, SLUG_UNKNOWN_TTL_MS);
  return result === 'missing';
}

/** Testlar uchun: eslab qolinganlarni tozalash */
export function clearSlugChecks() {
  remembered.clear();
  pending.clear();
}
