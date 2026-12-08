import { api } from './client';

export type OrderStatus = 'NEW' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface OrderListMeta {
  page: number;
  pageSize: number;
  total: number;
  statusCounts: Record<OrderStatus | 'all', number>;
}

/** «Yangi» holatdagi buyurtmalar soni (menyudagi nishon). Dashboard'dagi «Javob kutayotgan» bilan bir xil. */
export async function fetchNewOrdersCount(signal?: AbortSignal): Promise<number> {
  const list = await api.get<OrderListMeta>('/admin/orders', { query: { status: 'NEW', pageSize: 1 }, signal });
  return list.total;
}
