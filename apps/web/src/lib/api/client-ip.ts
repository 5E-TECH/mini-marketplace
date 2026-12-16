import { headers } from 'next/headers';

const IP = /^[0-9A-Fa-f:.]{2,45}$/;

/**
 * Mijoz IP'si API ga (`X-Forwarded-For`) — faqat serverda. Buyurtma sahifasi va ikkala rahmat sahifasi (FE-08
 * `lib/order-page/load.ts`, FE-10 savat) serverda tayyorlanadi: so'rov API ga sayt serveridan boradi, API esa buyurtma
 * sahifasini daqiqasiga 120 ta, `thank-you` ni 60 ta so'rov bilan IP bo'yicha cheklaydi — IP uzatilmasa hamma mijoz
 * bitta IP bo'lib sanaladi va reklama yoki ko'p buyurtma tushganda sahifa 429 bilan yiqiladi. API `trust proxy: 1` —
 * oxirgi qiymatni oladi; kiruvchi sarlavhadan ham oxirgisi (sayt oldidagi proksi qo'shgani) olinadi, boshidagilarini
 * mijoz o'zi yozishi mumkin. Proksi yo'q (lokal) — sarlavha yuborilmaydi.
 */
export async function clientIpHeaders(): Promise<Record<string, string> | undefined> {
  return forwardedIpHeaders(await headers());
}

/** `clientIpHeaders` ning o'zi — so'rov sarlavhalaridan (proxy'da `next/headers` yo'q, so'rov obyekti bor) */
export function forwardedIpHeaders(list: Headers): Record<string, string> | undefined {
  const forwarded = list
    .get('x-forwarded-for')
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1);
  const ip = forwarded ?? list.get('x-real-ip')?.trim();
  return ip && IP.test(ip) ? { 'X-Forwarded-For': ip } : undefined;
}
