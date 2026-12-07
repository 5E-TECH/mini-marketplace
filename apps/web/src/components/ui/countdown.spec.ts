import { getT } from '@/i18n';
import { countdownDays, countdownParts, secondsLeft } from './countdown';

describe('countdown (ProductTimer va PromotionTimer uchun umumiy)', () => {
  it('qolgan soniya yuqoriga yaxlitlanadi: «00:00:00» faqat haqiqatan tugaganda', () => {
    expect(secondsLeft(10_000, 0)).toBe(10);
    expect(secondsLeft(10_000, 1)).toBe(10);
    expect(secondsLeft(10_000, 9_999)).toBe(1);
    expect(secondsLeft(10_000, 10_000)).toBe(0);
    expect(secondsLeft(10_000, 20_000)).toBe(0);
  });

  it('kun, soat, daqiqa, soniya va «14:32:08»', () => {
    expect(countdownParts(2 * 86_400 + 14 * 3600 + 32 * 60 + 8)).toEqual({
      days: 2,
      hours: 14,
      minutes: 32,
      seconds: 8,
      clock: '14:32:08',
    });
    expect(countdownParts(59)).toMatchObject({ days: 0, clock: '00:00:59' });
    expect(countdownParts(86_400)).toMatchObject({ days: 1, clock: '00:00:00' });
  });

  it('kun chipi: «2 kun» / «2 дня», «5 дней»', () => {
    expect(countdownDays(2, 'uz', getT('uz'))).toBe('2 kun');
    expect(countdownDays(2, 'ru', getT('ru'))).toBe('2 дня');
    expect(countdownDays(5, 'ru', getT('ru'))).toBe('5 дней');
  });
});
