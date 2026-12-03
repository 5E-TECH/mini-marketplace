import { OrderStatus } from '../generated/prisma/enums.js';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  NEW: 'Yangi',
  CONFIRMED: 'Tasdiqlandi',
  SHIPPED: 'Yuborildi',
  DELIVERED: 'Yetkazildi',
  CANCELLED: 'Bekor qilindi',
};

/** Ruxsat etilgan o'tishlar: Yangi → Tasdiqlandi → Yuborildi → Yetkazildi; tugamaganini bekor qilish mumkin */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  NEW: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  CONFIRMED: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  SHIPPED: [OrderStatus.DELIVERED, OrderStatus.CANCELLED],
  DELIVERED: [],
  CANCELLED: [],
};

export const allowedTransitions = (from: OrderStatus): readonly OrderStatus[] => TRANSITIONS[from];
export const canTransition = (from: OrderStatus, to: OrderStatus) => TRANSITIONS[from].includes(to);

/** Qoldiq ayrilgan holatlar (tasdiqlangandan keyin) */
export const STOCK_DEDUCTED_STATUSES: readonly OrderStatus[] = [OrderStatus.CONFIRMED, OrderStatus.SHIPPED, OrderStatus.DELIVERED];
