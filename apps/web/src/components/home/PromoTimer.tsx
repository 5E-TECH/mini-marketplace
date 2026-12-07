'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { ClockIcon } from '@/components/icons';
import { useLocale, useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { countdownLabel, formatCountdown } from '@/lib/format';

const MINUTE_MS = 60_000;

/** Qolgan daqiqalar (yuqoriga yaxlitlangan) — qiymat faqat daqiqa almashganda o'zgaradi */
const minutesLeft = (endsAt: number, now: number) => Math.max(0, Math.ceil((endsAt - now) / MINUTE_MS));

interface PromoTimerProps {
  /** Aksiya tugash vaqti (ISO, UTC) */
  endsAt: string;
  /** Server render qilgan payt (epoch ms) — gidratsiyada server bilan bir xil matn chiqadi */
  serverNow: number;
  /** Joyiga qarab ko'rinish (aksiyalar sahifasi: to'q kartada oq matn) */
  className?: string;
}

/**
 * Aksiya taymeri: «Tugashiga 2 kun 14:32 qoldi». Soniyasiz, har daqiqa chegarasida yangilanadi;
 * tugaganda yo'qoladi (blokni `RefreshOnExpiry` yangilaydi).
 *
 * Hisob `Date.parse(endsAt) - Date.now()` — ikkalasi UTC epoch, telefonning vaqt mintaqasiga bog'liq emas.
 * Ekran o'quvchi so'z bilan eshitadi («Aksiya tugashiga 2 kun 14 soat 32 daqiqa qoldi»); `role="timer"` har
 * daqiqada o'qib bermaydi.
 */
export function PromoTimer({ endsAt, serverNow, className }: PromoTimerProps) {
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
        // Keyingi daqiqa chegarasigacha; oxirgisi — aynan tugash vaqti
        const delay = remaining - (Math.ceil(remaining / MINUTE_MS) - 1) * MINUTE_MS;
        timer = window.setTimeout(() => {
          onChange();
          schedule();
        }, delay);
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

  const minutes = useSyncExternalStore(
    subscribe,
    () => minutesLeft(end, Date.now()),
    () => minutesLeft(end, serverNow),
  );
  if (!minutes) return null;

  const remaining = minutes * MINUTE_MS;
  return (
    <p
      role="timer"
      aria-label={countdownLabel(remaining, locale, t)}
      className={cn(
        'mt-1 flex items-center gap-1.5 text-[13px] leading-4 font-medium text-sale md:mt-1.5 md:gap-2 md:text-sm md:leading-5 md:font-semibold',
        className,
      )}
    >
      <ClockIcon size={14} className="shrink-0 md:size-4" />
      {formatCountdown(remaining, locale, t)}
    </p>
  );
}
