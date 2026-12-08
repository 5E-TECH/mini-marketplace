import { ApiError } from '@/lib/api/client';

/** Yo'q deb bilingan manzil shuncha vaqt qayta so'ralmaydi, ms */
export const PROBE_MISS_TTL_MS = 60_000;
/** Eng ko'p eslab qolinadigan manzil: bot minglab yo'q manzilni aylansa ham xotira o'smaydi */
const MAX_MISSES = 2_000;
/**
 * Kalitning eng uzun bo'yi: chaqiruvchilar faqat to'g'ri slug'ni (200 belgigacha) tekshiradi, bu — ehtiyot chorasi.
 * Uzunroq kalit eslab qolinmaydi, xotira 2 000 × 256 belgidan oshmaydi.
 */
const MAX_KEY_LENGTH = 256;

/** kalit → qachongacha «yo'q» (ms) */
const misses = new Map<string, number>();

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

function rememberMiss(key: string) {
  if (key.length > MAX_KEY_LENGTH) return;
  // Muddati bir xil — Map tartibida birinchisi eng eskisi
  misses.delete(key);
  if (misses.size >= MAX_MISSES) {
    const oldest = misses.keys().next().value;
    if (oldest !== undefined) misses.delete(oldest);
  }
  misses.set(key, Date.now() + PROBE_MISS_TTL_MS);
}

/**
 * Til tekshiruvi so'rovi (mahsulot matni, ruscha statik sahifa) — yo'q manzil (404, noto'g'ri slug 400) 1 daqiqa
 * eslab qolinadi va shu vaqt ichida qayta so'ralmaydi (`null`).
 *
 * Tekshiruv sahifaning asosiy so'rovi bilan bir vaqtda boshlanadi — javobni kutmaydi, shuning uchun yo'q mahsulot,
 * yo'q statik sahifa va sotuvdan olingan mahsulotning buyurtma sahifasida ham ketadi. Next ma'lumot keshi faqat
 * muvaffaqiyatli javobni saqlaydi: busiz bunday manzilga har bot tashrifi API ga asosiy so'rovdan tashqari yana 1–2
 * so'rov bo'lardi. Topilgan javob bu yerda saqlanmaydi (Next keshi yoki React `cache` da), API xatosi (5xx, tarmoq)
 * ham — keyingi so'rov qayta urinadi. Mahsulot endi nashr qilinsa, tekshiruv ko'pi bilan 1 daqiqa «matn yo'q»
 * (ikkala til — tekshiruv olinmagandagi odatiy holat) deb turadi.
 */
export async function unlessMissing<T>(key: string, load: () => Promise<T>): Promise<T | null> {
  const until = misses.get(key);
  if (until !== undefined) {
    if (until > Date.now()) return null;
    misses.delete(key);
  }
  try {
    return await load();
  } catch (error) {
    if (!isNotFound(error)) throw error;
    rememberMiss(key);
    return null;
  }
}

/** Testlar uchun: eslab qolingan yo'q manzillarni tozalash */
export function clearProbeMisses() {
  misses.clear();
}
