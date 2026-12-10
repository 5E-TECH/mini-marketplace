'use client';

import { ClockIcon } from '@/components/icons';
import { countdownDays, countdownParts, SECOND_MS, useSecondsLeft } from '@/components/ui/countdown';
import { useLocale, useT } from '@/i18n/provider';
import { countdownLabel } from '@/lib/format';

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

  // Hisob aksiyalar sahifasidagi taymer bilan umumiy (`countdown.ts`): bir paytda bir xil raqamlar
  const seconds = useSecondsLeft(end, serverNow);
  if (!seconds) return null;

  const { days, clock: time } = countdownParts(seconds);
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
            {countdownDays(days, locale, t)}
          </span>
        )}
        <span aria-hidden="true" className={chip}>
          {time}
        </span>
      </span>
    </div>
  );
}
