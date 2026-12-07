'use client';

import { ClockIcon } from '@/components/icons';
import { countdownDays, countdownParts, SECOND_MS, useSecondsLeft } from '@/components/ui/countdown';
import type { Locale } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import type { MessageKey, Translate } from '@/i18n/translator';
import { cn } from '@/lib/cn';
import { countdownLabel, pluralForm } from '@/lib/format';

type Unit = 'day' | 'hour' | 'minute' | 'second';

/** Quti ostidagi so'z: «kun», «soat» / «дня», «часов» — raqamga qarab */
const unitLabel = (unit: Unit, value: number, locale: Locale, t: Translate) =>
  t(`promotions.units.${unit}.${pluralForm(locale, value)}` as MessageKey);

interface PromotionTimerProps {
  /** Aksiya tugash vaqti (ISO, UTC) */
  endsAt: string;
  /** Server chizgan payt (epoch ms) — gidratsiyada server bilan bir xil raqamlar */
  serverNow: number;
  /** To'q (birinchi) kartadami */
  dark: boolean;
}

/**
 * Aksiya kartasidagi taymer (FE-06): mobilda «Tugashiga [2 kun] [14:32:08]» qatori (MobilePromo), desktopda
 * kun / soat / daqiqa / soniya qutilari (DesktopPromo). Hisob mahsulot sahifasidagi `ProductTimer` bilan umumiy
 * (`useSecondsLeft`): bir paytda ikkalasida bir xil raqamlar (TC6), har soniyada yangilanadi. Tugaganda yo'qoladi —
 * sahifani `RefreshOnExpiry` yangilaydi. Ekran o'quvchi raqamlarni emas, so'z bilan eshitadi.
 */
export function PromotionTimer({ endsAt, serverNow, dark }: PromotionTimerProps) {
  const t = useT();
  const locale = useLocale();
  const seconds = useSecondsLeft(Date.parse(endsAt), serverNow);
  if (!seconds) return null;

  const parts = countdownParts(seconds);
  const [hours = '00', minutes = '00', secs = '00'] = parts.clock.split(':');
  const boxes: { unit: Unit; value: number; text: string }[] = [
    ...(parts.days > 0 ? [{ unit: 'day' as const, value: parts.days, text: String(parts.days) }] : []),
    { unit: 'hour', value: parts.hours, text: hours },
    { unit: 'minute', value: parts.minutes, text: minutes },
    { unit: 'second', value: parts.seconds, text: secs },
  ];
  const chip = cn(
    'rounded-lg px-2 py-1 whitespace-nowrap',
    dark ? 'bg-white text-brand' : 'bg-sale text-white', // oq — sale ustida 5.09:1
  );

  return (
    <div
      role="timer"
      aria-label={countdownLabel(seconds * SECOND_MS, locale, t)}
      className="self-stretch md:self-start"
    >
      {/* Mobil: bitta qator — mahsulot sahifasidagi chiplar bilan bir xil matn */}
      <div
        aria-hidden="true"
        className={cn(
          'flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 md:hidden',
          dark ? 'bg-white/10' : 'bg-white',
        )}
      >
        <span
          className={cn(
            'flex min-w-0 items-center gap-2 text-sm leading-5 font-semibold',
            dark ? 'text-white' : 'text-sale',
          )}
        >
          <ClockIcon size={18} className="shrink-0" />
          {t('promotions.timer')}
        </span>
        <span className="flex shrink-0 gap-1 font-display text-sm font-extrabold tabular-nums">
          {parts.days > 0 && <span className={chip}>{countdownDays(parts.days, locale, t)}</span>}
          <span className={chip}>{parts.clock}</span>
        </span>
      </div>

      {/* Desktop: qutilar */}
      <div aria-hidden="true" className="hidden flex-col gap-2 md:flex">
        <span className={cn('text-[13px] leading-4 font-semibold', dark ? 'text-promo-on-dark' : 'text-muted')}>
          {t('promotions.timer')}
        </span>
        <span className="flex flex-wrap gap-2">
          {boxes.map((box) => (
            <span
              key={box.unit}
              className={cn(
                'flex min-w-16 flex-col items-center rounded-xl px-2.5 py-2',
                dark ? 'bg-white/10' : 'bg-white',
              )}
            >
              <span
                className={cn(
                  'font-display text-2xl leading-[30px] font-extrabold tabular-nums',
                  dark ? 'text-white' : 'text-sale',
                )}
              >
                {box.text}
              </span>
              <span className={cn('text-xs leading-4', dark ? 'text-promo-on-dark' : 'text-muted')}>
                {unitLabel(box.unit, box.value, locale, t)}
              </span>
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}
