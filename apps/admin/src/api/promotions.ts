import { api } from './client';

export type PromotionStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'DISABLED';

export interface PromotionListMeta {
  statusCounts: Record<PromotionStatus | 'all', number>;
}

/** Hozir faol aksiyalar soni («Yana» menyusidagi «2 faol») */
export async function fetchActivePromotionsCount(signal?: AbortSignal): Promise<number> {
  const list = await api.get<PromotionListMeta>('/admin/promotions', { query: { status: 'ACTIVE' }, signal });
  return list.statusCounts.ACTIVE;
}
