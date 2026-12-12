import { formatTashkent } from '../common/time.js';
import type { DeliveryMethod, OrderSource } from '../generated/prisma/enums.js';

export const ORDER_SOURCE_LABELS: Record<OrderSource, string> = {
  CART: 'Savat',
  ONE_CLICK: 'Bir klikda',
  ORDER_PAGE: 'Buyurtma sahifasi',
};

/** «468 000 soʻm» — ʻ (U+02BB), saytdagi narxlar bilan bir xil */
const money = (value: number) => `${value.toLocaleString('ru-RU').replace(/ /g, ' ')} soʻm`;

/** UTM bo'yicha manba: «instagram / kuzgi_aksiya» yoki «To'g'ridan-to'g'ri» */
export function utmLabel(order: { utmSource: string | null; utmCampaign: string | null }): string {
  if (!order.utmSource) return "To'g'ridan-to'g'ri";
  return order.utmCampaign ? `${order.utmSource} / ${order.utmCampaign}` : order.utmSource;
}

export interface OrderMessage {
  id: number;
  createdAt: Date;
  source: OrderSource;
  customerName: string;
  customerPhone: string;
  deliveryMethod: DeliveryMethod | null;
  address: string | null;
  comment: string | null;
  subtotal: number;
  deliveryFee: number | null;
  total: number;
  utmSource: string | null;
  utmCampaign: string | null;
  items: { productName: string; sku: string; quantity: number; lineTotal: number }[];
}

/**
 * Do'kon guruhiga yangi buyurtma xabari: raqam, manba, mijoz, telefon, yetkazish, mahsulotlar, summa.
 * Oddiy matn (parse_mode yo'q) — ismdagi <b> yoki _ belgilari xabarni buzmaydi.
 * Telefon xalqaro ko'rinishda alohida qatorda — Telegram uni bosiladigan raqam qiladi (bosilsa qo'ng'iroq).
 */
export function newOrderMessage(order: OrderMessage): string {
  const delivery =
    order.deliveryMethod === 'PICKUP'
      ? 'Olib ketish'
      : order.deliveryMethod === 'COURIER'
        ? `Kuryer — ${order.address ?? ''}`
        : 'Menejer bilan kelishiladi';
  const fee = order.deliveryFee === null ? 'kelishiladi' : order.deliveryFee === 0 ? 'bepul' : money(order.deliveryFee);
  return [
    `🛍 Yangi buyurtma #${order.id}`,
    `Manba: ${ORDER_SOURCE_LABELS[order.source]} · ${utmLabel(order)}`,
    `Vaqt: ${formatTashkent(order.createdAt)}`,
    '',
    `Mijoz: ${order.customerName}`,
    `Telefon: ${order.customerPhone}`,
    `Yetkazish: ${delivery}`,
    ...(order.address && order.deliveryMethod !== 'COURIER' ? [`Manzil: ${order.address}`] : []),
    '',
    ...order.items.map((item) => `• ${item.productName} (${item.sku}) × ${item.quantity} — ${money(item.lineTotal)}`),
    '',
    `Mahsulotlar: ${money(order.subtotal)}`,
    `Yetkazish: ${fee}`,
    `Jami: ${money(order.total)}`,
    ...(order.comment ? ['', `Izoh: ${order.comment}`] : []),
  ].join('\n');
}
