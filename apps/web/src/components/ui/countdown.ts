import { useCallback, useSyncExternalStore } from 'react';
import type { Locale } from '@/i18n/config';
import type { MessageKey, Translate } from '@/i18n/translator';
import { pluralForm, type PluralForm } from '@/lib/format';

/**
 * Soniya aniqligidagi aksiya taymeri (mahsulot sahifasi — `ProductTimer`, aksiyalar sahifasi — `PromotionTimer`):
 * bir xil hisob, ikkala sahifada bir paytda bir xil raqamlar (FE-06 TC6). Bosh sahifadagi `PromoTimer` — daqiqa
 * aniqligida (maketida soniya yo'q).
 */
export const SECOND_MS = 1000;

/** Qolgan soniyalar (yuqoriga yaxlitlangan): «00:00:00» faqat haqiqatan tugaganda */
export const secondsLeft = (endsAt: number, now: number) => Math.max(0, Math.ceil((endsAt - now) / SECOND_MS));

const pad2 = (value: number) => String(value).padStart(2, '0');

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** Kundan ortig'i: «14:32:08» */
  clock: string;
}

/** Qolgan soniyalar → kun, soat, daqiqa, soniya */
export function countdownParts(total: number): CountdownParts {
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return { days, hours, minutes, seconds, clock: [hours, minutes, seconds].map(pad2).join(':') };
}

const DAY_KEYS = {
  one: 'home.timer.day.one',
  few: 'home.timer.day.few',
  many: 'home.timer.day.many',
} as const satisfies Record<PluralForm, MessageKey>;

/** Kun chipi: «2 kun» / «2 дня» */
export const countdownDays = (days: number, locale: Locale, t: Translate) =>
  t(DAY_KEYS[pluralForm(locale, days)], { count: days });

/**
 * Tugashigacha qolgan soniyalar; har soniya chegarasida yangilanadi (setInterval kabi siljimaydi). Gidratsiyada
 * server chizgan payt (`serverNow`) bilan hisoblanadi — matn server bilan bir xil. Fon oynasidan qaytganda darhol.
 */
export function useSecondsLeft(endsAt: number, serverNow: number): number {
  const subscribe = useCallback(
    (onChange: () => void) => {
      let timer: number | undefined;
      const schedule = () => {
        window.clearTimeout(timer);
        const remaining = endsAt - Date.now();
        if (!(remaining > 0)) return;
        // Keyingi soniya chegarasigacha (setInterval kabi siljimaydi)
        timer = window.setTimeout(
          () => {
            onChange();
            schedule();
          },
          remaining % SECOND_MS || SECOND_MS,
        );
      };
      // Fon oynasida taymerlar sekinlashadi — qaytganda darhol yangilanadi
      const onVisible = () => {
        if (document.visibilityState !== 'visible') return;
        onChange();
        schedule();
      };
      schedule();
      document.addEventListener('visibilitychange', onVisible);
      return () => {
        window.clearTimeout(timer);
        document.removeEventListener('visibilitychange', onVisible);
      };
    },
    [endsAt],
  );

  return useSyncExternalStore(
    subscribe,
    () => secondsLeft(endsAt, Date.now()),
    () => secondsLeft(endsAt, serverNow),
  );
}
