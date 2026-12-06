import { bannerState } from './banner-status.js';

const at = (iso: string) => new Date(iso);
const banner = (startsAt: string | null, endsAt: string | null, isActive = true) => ({ isActive, startsAt: startsAt ? at(startsAt) : null, endsAt: endsAt ? at(endsAt) : null });

describe('Banner holati muddat bo‘yicha (TC1)', () => {
  const start = '2026-12-10T05:00:00Z';
  const end = '2026-12-20T18:59:00Z';
  it.each([
    ['boshlanishdan oldin', '2026-12-10T04:59:59Z', 'SCHEDULED'],
    ['boshlanish daqiqasida', start, 'ACTIVE'],
    ['o‘rtada', '2026-12-15T12:00:00Z', 'ACTIVE'],
    ['tugashdan bir soniya oldin', '2026-12-20T18:58:59Z', 'ACTIVE'],
    ['tugash daqiqasida', end, 'ENDED'],
    ['tugagandan keyin', '2026-12-21T00:00:00Z', 'ENDED'],
  ])('%s → %s', (_label, now, state) => {
    expect(bannerState(banner(start, end), at(now))).toBe(state);
  });

  it('muddatsiz — doim faol; o‘chirilgan — muddatidan qat’i nazar o‘chiq', () => {
    expect(bannerState(banner(null, null), at('2030-01-01T00:00:00Z'))).toBe('ACTIVE');
    expect(bannerState(banner(null, end), at('2026-12-01T00:00:00Z'))).toBe('ACTIVE');
    expect(bannerState(banner(start, end, false), at('2026-12-15T00:00:00Z'))).toBe('DISABLED');
  });
});
