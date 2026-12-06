export type BannerState = 'ACTIVE' | 'SCHEDULED' | 'ENDED' | 'DISABLED';

export const BANNER_STATE_LABELS: Record<BannerState, string> = {
  ACTIVE: 'Faol',
  SCHEDULED: 'Rejalashtirilgan',
  ENDED: 'Tugagan',
  DISABLED: 'Oʻchirilgan',
};

/**
 * Banner holati shu daqiqada: muddat bo'yicha o'zi chiqadi va yo'qoladi (alohida vazifa kerak emas).
 * Boshlanish — shu daqiqadan, tugash — shu daqiqagacha (tugash vaqtida endi ko'rinmaydi).
 */
export function bannerState(banner: { isActive: boolean; startsAt: Date | null; endsAt: Date | null }, now = new Date()): BannerState {
  if (!banner.isActive) return 'DISABLED';
  if (banner.startsAt && banner.startsAt > now) return 'SCHEDULED';
  if (banner.endsAt && banner.endsAt <= now) return 'ENDED';
  return 'ACTIVE';
}

/** Saytda ko'rinadigan bannerlar sharti (Prisma where) */
export const visibleBannerWhere = (now = new Date()) => ({
  isActive: true,
  AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
});
