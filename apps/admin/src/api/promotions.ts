import { api } from './client';

export type PromotionStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'DISABLED';

export interface PromotionListMeta {
  statusCounts: Record<PromotionStatus | 'all', number>;
}

/**
 * Hozir faol aksiyalar soni («Yana» menyusidagi «2 faol»). `statusCounts` filtrga bog'liq emas, shuning uchun
 * eng yengil ro'yxat so'raladi: API faol va rejalashtirilgan aksiyalarning har biri uchun narx tahlilini
 * hisoblaydi (barcha mahsulotlar bo'yicha), o'chirilganlari uchun esa yo'q.
 */
export async function fetchActivePromotionsCount(signal?: AbortSignal): Promise<number> {
  const list = await api.get<PromotionListMeta>('/admin/promotions', { query: { status: 'DISABLED' }, signal });
  return list.statusCounts.ACTIVE;
}
