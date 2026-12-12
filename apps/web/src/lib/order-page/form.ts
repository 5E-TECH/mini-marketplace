import type { Locale } from '@/i18n/config';
import type { Attribution } from '@/lib/analytics/attribution';
import type { CreateOrderBody } from '@/lib/api/orders';
import { isUzPhone, toE164, UZ_PHONE_DIGITS } from '@/lib/phone';

/** Buyurtma sahifasi formasi (FE-08): sof funksiyalar — tekshiruv, API body, takroriy yuborish kaliti. */

export interface OrderFormValues {
  name: string;
  /** Faqat raqamlar, +998 siz: «901234567» */
  phone: string;
  address: string;
  quantity: number;
}

export type OrderField = 'name' | 'phone' | 'address';

/**
 * Forma bo'limi — pastdagi doimiy tugma shu yerga olib keladi. Server sahifasi ham ishlatadi: client komponent
 * (`OrderForm`) faylidan eksport qilinsa serverda satr emas, client havolasi bo'lib qolardi.
 */
export const ORDER_FORM_ID = 'buyurtma';

/** Maydon id si (sahifada bitta forma): doimiy tugma ism maydoniga fokus beradi */
export const orderFieldId = (field: OrderField) => `order-${field}`;

/** Maydonlar sahifadagi tartibda — fokus birinchi xatoga */
export const ORDER_FIELDS: readonly OrderField[] = ['name', 'phone', 'address'];

export type OrderFieldError = 'nameRequired' | 'phoneRequired' | 'phoneIncomplete' | 'phoneInvalid' | 'addressInvalid';

export type OrderFieldErrors = Partial<Record<OrderField, OrderFieldError>>;

/** API cheklovlari (order.schemas.ts): ism 2–100, manzil 500 belgigacha */
export const NAME_MAX = 100;
export const ADDRESS_MAX = 500;

/**
 * Yuborishdan oldingi tekshiruv: faqat ism va telefon majburiy (manzil ixtiyoriy).
 * Telefon: bo'sh — «kiriting», 9 raqamdan kam («90 123 45 6») — «to'liq kiriting», bunday raqam bo'lmaydi
 * («09 012 34 56» — oldiga 0 qo'shib yozilgan) — «noto'g'ri, masalan: 90 123 45 67».
 */
export function validateOrderForm(values: Pick<OrderFormValues, 'name' | 'phone'>): OrderFieldErrors {
  const errors: OrderFieldErrors = {};
  if (values.name.trim().length < 2) errors.name = 'nameRequired';
  if (!values.phone) errors.phone = 'phoneRequired';
  else if (values.phone.length < UZ_PHONE_DIGITS) errors.phone = 'phoneIncomplete';
  else if (!isUzPhone(values.phone)) errors.phone = 'phoneInvalid';
  return errors;
}

/** Birinchi xato maydon (sahifadagi tartibda) */
export function firstInvalidField(errors: OrderFieldErrors): OrderField | null {
  return ORDER_FIELDS.find((field) => errors[field]) ?? null;
}

/**
 * API maydon xatolari (400) → formadagi maydonlar. API matni o'zbekcha — saytda lug'atdagi matn chiqadi
 * (ruscha sahifada ham ruscha). Formada yo'q maydon (masalan, `items`) — `other`.
 */
export function mapServerFieldErrors(fields: Record<string, string>): { errors: OrderFieldErrors; other: boolean } {
  const errors: OrderFieldErrors = {};
  let other = false;
  for (const field of Object.keys(fields)) {
    if (field === 'customerName') errors.name = 'nameRequired';
    else if (field === 'phone') errors.phone = 'phoneInvalid';
    else if (field === 'address') errors.address = 'addressInvalid';
    else other = true;
  }
  return { errors, other };
}

interface BuildOrderBodyInput {
  values: OrderFormValues;
  productId: number;
  /** Mijoz ko'rgan (tasdiqlagan) narx: server narxi boshqa bo'lsa — 409 PRICE_CHANGED */
  price: number;
  locale: Locale;
  attribution?: Attribution;
  meta?: CreateOrderBody['meta'];
  confirmDuplicate?: boolean;
}

/** `POST /orders` body: manba — buyurtma sahifasi, UTM va fbclid bilan; narx o'zgarsa — avval so'raladi */
export function buildOrderBody({
  values,
  productId,
  price,
  locale,
  attribution,
  meta,
  confirmDuplicate,
}: BuildOrderBodyInput): CreateOrderBody {
  const address = values.address.trim().slice(0, ADDRESS_MAX);
  return {
    source: 'ORDER_PAGE',
    lang: locale,
    customerName: values.name.trim().slice(0, NAME_MAX),
    phone: toE164(values.phone) ?? '',
    ...(address ? { address } : {}),
    items: [{ productId, quantity: values.quantity, price }],
    ...(attribution?.utm ? { utm: attribution.utm } : {}),
    ...(attribution?.fbclid ? { fbclid: attribution.fbclid } : {}),
    ...(attribution?.landingPath ? { landingPath: attribution.landingPath } : {}),
    ...(attribution?.referrer ? { referrer: attribution.referrer } : {}),
    ...(meta && Object.values(meta).some(Boolean) ? { meta } : {}),
    ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
    onPriceChange: 'ask',
  };
}

/**
 * Buyurtmani belgilaydigan qism (ism, telefon, manzil, mahsulot, miqdor). Kalit shu o'zgarmaguncha bir xil
 * qoladi: tez bosish yoki internet uzilib qayta yuborish — bitta buyurtma; mijoz ma'lumotni o'zgartirsa — yangi kalit.
 *
 * Narx kirmaydi: javob yo'qolgandan keyin aksiya tugab, mijoz yangi narxga rozi bo'lib qayta yuborsa ham o'sha kalit —
 * API kalit bo'yicha avvalgi buyurtmani qaytaradi (narxga qaramaydi). 409 PRICE_CHANGED da buyurtma yaratilmaydi,
 * shuning uchun o'sha kalit bilan tasdiqlangan narxni yuborish ham xavfsiz. Narx body'da qoladi (`onPriceChange`).
 */
export function orderSignature(body: CreateOrderBody): string {
  const items = body.items.map(({ productId, quantity }) => [productId, quantity]);
  return JSON.stringify([body.customerName, body.phone, body.address ?? '', items]);
}
