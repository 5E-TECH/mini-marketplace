import { headers } from 'next/headers';

const IP = /^[0-9A-Fa-f:.]{2,45}$/;

/**
 * Mijoz IP'si API ga (`X-Forwarded-For`) — faqat serverda. Rahmat sahifasi serverda tayyorlanadi: so'rov API ga sayt
 * serveridan boradi, API esa `thank-you` ni daqiqasiga 60 ta so'rov bilan IP bo'yicha cheklaydi — IP uzatilmasa hamma
 * mijoz bitta IP bo'lib sanaladi va ko'p buyurtma tushganda sahifa 429 bilan yiqiladi. API `trust proxy: 1` — oxirgi
 * qiymatni oladi; kiruvchi sarlavhadan ham oxirgisi (sayt oldidagi proksi qo'shgani) olinadi, boshidagilarini mijoz
 * o'zi yozishi mumkin. Proksi yo'q (lokal) — sarlavha yuborilmaydi.
 *
 * FE-08 dagi `lib/order-page/load.ts#clientIpHeaders` bilan bir xil: ikkalasi dev'ga tushgach bittasi qoldiriladi.
 */
export async function clientIpHeaders(): Promise<Record<string, string> | undefined> {
  const list = await headers();
  const forwarded = list
    .get('x-forwarded-for')
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1);
  const ip = forwarded ?? list.get('x-real-ip')?.trim();
  return ip && IP.test(ip) ? { 'X-Forwarded-For': ip } : undefined;
}
