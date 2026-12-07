'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { ClockIcon } from '@/components/icons';
import { useLocale, useT } from '@/i18n/provider';
import type { MessageKey } from '@/i18n/translator';
import { countdownLabel, pluralForm, type PluralForm } from '@/lib/format';

const SECOND_MS = 1000;

/** Qolgan soniyalar (yuqoriga yaxlitlangan): «00:00:00» faqat haqiqatan tugaganda */
const secondsLeft = (endsAt: number, now: number) => Math.max(0, Math.ceil((endsAt - now) / SECOND_MS));

const DAY_KEYS = {
  one: 'home.timer.day.one',
  few: 'home.timer.day.few',
  many: 'home.timer.day.many',
} as const satisfies Record<PluralForm, MessageKey>;

const pad2 = (value: number) => String(value).padStart(2, '0');

interface ProductTimerProps {
  /** Aksiya (chegirma) tugash vaqti (ISO, UTC) */
  endsAt: string;
  /** Server render qilgan payt (epoch ms) — gidratsiyada server bilan bir xil matn */
  serverNow: number;
  /** Aksiya nomi: «Kuzgi aksiya tugashiga» (yo'q bo'lsa — «Aksiya tugashiga») */
  name?: string | null;
}

/**
 * Mahsulot sahifasidagi aksiya taymeri (maket: «Aksiya tugashiga [2 kun] [14:32:08]»): kun va soat:daqiqa:soniya
 * qizil chiplarda, har soniyada yangilanadi. Tugash vaqti bosh sahifa taymeri bilan bir xil (`endsAt` — UTC epoch,
 * telefon vaqt mintaqasiga bog'liq emas). Tugaganda yo'qoladi — sahifani `RefreshOnExpiry` yangilaydi.
 * Ekran o'quvchi chiplarni emas, so'z bilan nomini eshitadi («Aksiya tugashiga 2 kun 14 soat 33 daqiqa qoldi»).
 */
export function ProductTimer({ endsAt, serverNow, name }: ProductTimerProps) {
  const t = useT();
  const locale = useLocale();
  const end = Date.parse(endsAt);

  const subscribe = useCallback(
    (onChange: () => void) => {
      let timer: number | undefined;
      const schedule = () => {
        window.clearTimeout(timer);
        const remaining = end - Date.now();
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
    [end],
  );

  const seconds = useSyncExternalStore(
    subscribe,
    () => secondsLeft(end, Date.now()),
    () => secondsLeft(end, serverNow),
  );
  if (!seconds) return null;

  const days = Math.floor(seconds / 86_400);
  const time = [Math.floor((seconds % 86_400) / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map(pad2)
    .join(':');
  const chip = 'rounded-lg bg-sale px-2 py-1 whitespace-nowrap md:px-2.5 md:py-[5px]';

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-2 rounded-field bg-sale-soft px-3.5 py-3 md:gap-x-3 md:px-4">
      {/* Matn to'q qizil (sale-ink): och qizil fonda oddiy `text-sale` kontrasti 4.5:1 ga yetmaydi */}
      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold break-words text-sale-ink md:text-[15px]">
        <ClockIcon size={18} className="shrink-0" />
        {name ? t('product.timerNamed', { name }) : t('product.timer')}
      </span>
      <span
        role="timer"
        aria-label={countdownLabel(seconds * SECOND_MS, locale, t)}
        className="flex gap-1 font-display text-sm font-extrabold text-white tabular-nums md:gap-1.5 md:text-[15px]"
      >
        {days > 0 && (
          <span aria-hidden="true" className={chip}>
            {t(DAY_KEYS[pluralForm(locale, days)], { count: days })}
          </span>
        )}
        <span aria-hidden="true" className={chip}>
          {time}
        </span>
      </span>
    </div>
  );
}
