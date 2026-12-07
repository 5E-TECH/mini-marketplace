import { getT } from '@/i18n';
import {
  countdownLabel,
  countdownParts,
  formatCountdown,
  formatDiscount,
  formatNumber,
  formatPrice,
  pluralForm,
} from './format';

/** Testda bo'linmaydigan bo'sh joyni oddiy bo'sh joy bilan solishtirish uchun */
const plain = (value: string) => value.replace(/ /g, ' ');

describe('formatPrice', () => {
  it('TC5: 1250000 → «1 250 000 soʻm», ruscha «1 250 000 сум»', () => {
    expect(plain(formatPrice(1_250_000, 'uz'))).toBe('1 250 000 soʻm');
    expect(plain(formatPrice(1_250_000, 'ru'))).toBe('1 250 000 сум');
  });

  it("raqam guruhlari bo'linmaydigan bo'sh joy bilan — narx ikki qatorga bo'linmaydi", () => {
    expect(formatPrice(189_000, 'uz')).toBe('189 000 soʻm');
  });

  it('kichik va katta sonlar, kasr yaxlitlanadi', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(999)).toBe('999');
    expect(plain(formatNumber(1000))).toBe('1 000');
    expect(plain(formatNumber(12_345_678))).toBe('12 345 678');
    expect(plain(formatNumber(1999.6))).toBe('2 000');
    expect(plain(formatNumber(-15000))).toBe('-15 000');
  });
});

describe('formatDiscount', () => {
  it('minus belgisi bilan (tire emas)', () => {
    expect(formatDiscount(20)).toBe('−20%');
    expect(formatDiscount(14.6)).toBe('−15%');
  });
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('aksiya taymeri (countdown)', () => {
  it('kun, soat, daqiqa; soniyasiz — daqiqa yuqoriga yaxlitlanadi', () => {
    expect(countdownParts(2 * DAY + 14 * HOUR + 31 * MINUTE + 1)).toEqual({ days: 2, hours: 14, minutes: 32 });
    expect(countdownParts(2 * DAY + 14 * HOUR + 32 * MINUTE)).toEqual({ days: 2, hours: 14, minutes: 32 });
    expect(countdownParts(DAY)).toEqual({ days: 1, hours: 0, minutes: 0 });
    // 30 soniya qolsa ham «00:01» — nol faqat haqiqatan tugaganda
    expect(countdownParts(30_000)).toEqual({ days: 0, hours: 0, minutes: 1 });
  });

  it("TC4: tugagan (0 yoki o'tib ketgan) — null, matn bo'sh", () => {
    expect(countdownParts(0)).toBeNull();
    expect(countdownParts(-5_000)).toBeNull();
    expect(countdownParts(Number.NaN)).toBeNull();
    expect(formatCountdown(0, 'uz', getT('uz'))).toBe('');
    expect(countdownLabel(-1, 'ru', getT('ru'))).toBe('');
  });

  it('ruscha son shakllari: 1, 2, 5, 11, 21, 22, 25 (o‘zbekchada so‘z o‘zgarmaydi)', () => {
    const forms = [1, 2, 5, 11, 12, 14, 21, 22, 25, 101, 111].map((n) => pluralForm('ru', n));
    expect(forms).toEqual(['one', 'few', 'many', 'many', 'many', 'many', 'one', 'few', 'many', 'one', 'many']);
    const t = getT('ru');
    expect(formatCountdown(1 * DAY + HOUR, 'ru', t)).toBe('До конца акции: 1 день 01:00');
    expect(formatCountdown(2 * DAY + 14 * HOUR + 32 * MINUTE, 'ru', t)).toBe('До конца акции: 2 дня 14:32');
    expect(formatCountdown(5 * DAY, 'ru', t)).toBe('До конца акции: 5 дней 00:00');
    expect(formatCountdown(11 * DAY, 'ru', t)).toBe('До конца акции: 11 дней 00:00');
    expect(formatCountdown(21 * DAY, 'ru', t)).toBe('До конца акции: 21 день 00:00');
    expect(formatCountdown(22 * DAY, 'ru', t)).toBe('До конца акции: 22 дня 00:00');
    expect(formatCountdown(25 * DAY, 'ru', t)).toBe('До конца акции: 25 дней 00:00');
    expect(pluralForm('uz', 1)).toBe('one');
    expect(pluralForm('uz', 2)).toBe('many');
  });

  it('matn: «Tugashiga 2 kun 14:32 qoldi», bir kundan kam — kunsiz', () => {
    const t = getT('uz');
    expect(formatCountdown(2 * DAY + 14 * HOUR + 32 * MINUTE, 'uz', t)).toBe('Tugashiga 2 kun 14:32 qoldi');
    expect(formatCountdown(3 * HOUR + 5 * MINUTE, 'uz', t)).toBe('Tugashiga 03:05 qoldi');
    expect(formatCountdown(30_000, 'uz', t)).toBe('Tugashiga 00:01 qoldi');
    expect(formatCountdown(45 * MINUTE, 'ru', getT('ru'))).toBe('До конца акции: 00:45');
  });

  it("ekran o'quvchi uchun so'z bilan, nol qismlar tushiriladi", () => {
    const remaining = 2 * DAY + 14 * HOUR + 32 * MINUTE;
    expect(countdownLabel(remaining, 'uz', getT('uz'))).toBe('Aksiya tugashiga 2 kun 14 soat 32 daqiqa qoldi');
    expect(countdownLabel(remaining, 'ru', getT('ru'))).toBe('До конца акции: 2 дня 14 часов 32 минуты');
    expect(countdownLabel(DAY + 21 * HOUR + MINUTE, 'ru', getT('ru'))).toBe('До конца акции: 1 день 21 час 1 минута');
    expect(countdownLabel(5 * MINUTE, 'ru', getT('ru'))).toBe('До конца акции: 5 минут');
    expect(countdownLabel(DAY, 'uz', getT('uz'))).toBe('Aksiya tugashiga 1 kun qoldi');
  });

  it("C: taymer telefonning vaqt mintaqasiga bog'liq emas (Toshkent vaqti)", () => {
    // Seed aksiyasi: 27-dekabr 23:59 Toshkent vaqti = 18:59 UTC
    const endsAt = Date.parse('2026-12-27T18:59:00.000Z');
    // Bir lahzaning o'zi turli mintaqa yozuvida
    const moments = ['2026-12-25T13:27:00+05:00', '2026-12-25T08:27:00Z', '2026-12-25T03:27:00-05:00'].map((v) =>
      Date.parse(v),
    );
    for (const tz of ['Asia/Tashkent', 'America/New_York', 'Pacific/Kiritimati']) {
      vi.stubEnv('TZ', tz);
      for (const now of moments) {
        expect(formatCountdown(endsAt - now, 'uz', getT('uz'))).toBe('Tugashiga 2 kun 10:32 qoldi');
      }
    }
    vi.unstubAllEnvs();
  });
});
