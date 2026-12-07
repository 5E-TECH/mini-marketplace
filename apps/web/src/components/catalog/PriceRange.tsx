'use client';

import { useId, useState, type KeyboardEvent } from 'react';
import { fieldClass } from '@/components/ui/TextField';
import { useLocale, useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { formatNumber, formatPrice } from '@/lib/format';
import { normalizePriceRange, parsePrice } from '@/lib/catalog/params';
import type { PriceBounds } from './types';

export interface PriceValue {
  priceFrom?: number;
  priceTo?: number;
}

export interface PriceCommit {
  /** «Dan» va «gacha» joyi almashtirildi */
  swapped: boolean;
  /** `field` — maydondan chiqildi yoki Enter; `pointer` — slayder qo'yib yuborildi; `key` — slayder strelka bilan */
  source: 'field' | 'pointer' | 'key';
}

interface PriceRangeProps extends PriceValue {
  /** Slayder chegaralari; yo'q yoki bitta narx bo'lsa — slayder chiqmaydi */
  bounds: PriceBounds | null;
  /** Har o'zgarishda (filtr oynasi: tugmadagi son yangilanadi) */
  onChange: (value: PriceValue) => void;
  /** Tugallangan o'zgarish: maydondan chiqildi, Enter, slayder qo'yib yuborildi (desktop: qo'llanadi) */
  onCommit?: (value: PriceValue, commit: PriceCommit) => void;
  /** `sheet` — mobil oyna (46 px maydon, 24 px tutqich), `aside` — desktop paneli (42 px, 18 px) */
  size: 'sheet' | 'aside';
}

type Field = 'from' | 'to';

const text = (value: number | undefined) => (value === undefined ? '' : formatNumber(value));

/**
 * Slayder chegaralari va qadami: narxlar ming so'mga yaxlit. Chegaralar qadamga moslanadi (119 200 → 119 000,
 * 499 345 → 500 000) — aks holda brauzer tutqichni eng qimmat narxgacha yetkazmaydi va chekka «chegarasiz» bo'lmaydi.
 */
function sliderScale(bounds: PriceBounds) {
  const step = bounds.max - bounds.min >= 10_000 ? 1000 : 1;
  return { step, min: Math.floor(bounds.min / step) * step, max: Math.ceil(bounds.max / step) * step };
}

/*
 * Slayder tutqichi: ko'rinishi 24 px (desktop 18 px) doira, bosish maydoni 44 px — shaffof chegara
 * (`background-clip: padding-box`), halqa — ichki soya. Kirish maydonining o'zi bosilmaydi (faqat tutqichlar):
 * ikki slayder ustma-ust turadi.
 */
const thumbBase =
  'pointer-events-none absolute inset-x-[-10px] top-0 h-11 w-[calc(100%+20px)] appearance-none bg-transparent outline-none ' +
  '[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-11 [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-transparent [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:bg-clip-padding [&::-webkit-slider-thumb]:shadow-[inset_0_0_0_2px_var(--color-brand)] ' +
  '[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:size-11 [&::-moz-range-thumb]:cursor-grab [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-transparent [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:bg-clip-padding [&::-moz-range-thumb]:shadow-[inset_0_0_0_2px_var(--color-brand)] ' +
  '[&::-moz-range-track]:bg-transparent [&::-webkit-slider-runnable-track]:bg-transparent ' +
  'focus-visible:[&::-webkit-slider-thumb]:shadow-[inset_0_0_0_2px_var(--color-brand),0_0_0_2px_var(--color-white),0_0_0_4px_var(--color-brand)] ' +
  'focus-visible:[&::-moz-range-thumb]:shadow-[inset_0_0_0_2px_var(--color-brand),0_0_0_2px_var(--color-white),0_0_0_4px_var(--color-brand)]';

const thumbSize = {
  // 44 − 2×10 = 24 px
  sheet: '[&::-webkit-slider-thumb]:border-[10px] [&::-moz-range-thumb]:border-[10px]',
  // 44 − 2×13 = 18 px
  aside: '[&::-webkit-slider-thumb]:border-[13px] [&::-moz-range-thumb]:border-[13px]',
};

/**
 * Narx oralig'i: «dan» va «gacha» maydonlari (raqamlar «100 000» ko'rinishida) va ikki tutqichli slayder.
 * «Dan» «gacha»dan katta kiritilsa (C: 500 000 va 100 000) — maydondan chiqqanda joyi almashtiriladi
 * va bu haqda xabar chiqadi (API bunday so'rovni qabul qilmaydi).
 */
export function PriceRange({ priceFrom, priceTo, bounds, onChange, onCommit, size }: PriceRangeProps) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  // Yozilayotgan maydon matni («100 0» kabi chala ham); qolgan paytda maydonda — qiymatning chiroyli ko'rinishi
  const [editing, setEditing] = useState<{ field: Field; text: string } | null>(null);
  const [swapped, setSwapped] = useState(false);

  const values: Record<Field, number | undefined> = { from: priceFrom, to: priceTo };
  const shown = (field: Field) => (editing?.field === field ? editing.text : text(values[field]));

  /** Maydondan chiqildi yoki Enter: chiroyli ko'rinish, kerak bo'lsa joyini almashtirish */
  const finish = () => {
    const range = normalizePriceRange(parsePrice(shown('from')), parsePrice(shown('to')));
    setEditing(null);
    setSwapped(range.swapped);
    const value = { priceFrom: range.priceFrom, priceTo: range.priceTo };
    onChange(value);
    onCommit?.(value, { swapped: range.swapped, source: 'field' });
  };

  const input = (field: Field) => (
    <input
      id={`${id}-${field}`}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      enterKeyHint="done"
      aria-label={t(field === 'from' ? 'catalog.priceFrom' : 'catalog.priceTo')}
      placeholder={bounds ? formatNumber(field === 'from' ? bounds.min : bounds.max) : undefined}
      value={shown(field)}
      onFocus={() => setEditing({ field, text: text(values[field]) })}
      onChange={(event) => {
        const typed = event.target.value.replace(/[^\d\s]/g, '');
        setEditing({ field, text: typed });
        setSwapped(false);
        onChange({ priceFrom, priceTo, [field === 'from' ? 'priceFrom' : 'priceTo']: parsePrice(typed) });
      }}
      onBlur={finish}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        finish();
      }}
      className={fieldClass(
        false,
        cn('min-w-0', size === 'sheet' ? 'h-[46px] px-3 text-[15px]' : 'h-[42px] px-2.5 text-sm'),
      )}
    />
  );

  return (
    <div className="flex flex-col">
      <div className={cn('grid grid-cols-2', size === 'sheet' ? 'gap-2.5' : 'gap-2')}>
        {input('from')}
        {input('to')}
      </div>

      {bounds !== null && bounds.max > bounds.min && (
        <PriceSlider
          bounds={bounds}
          value={{ priceFrom, priceTo }}
          size={size}
          labels={{ min: t('catalog.priceMin'), max: t('catalog.priceMax') }}
          valueText={(value) => formatPrice(value, locale)}
          onChange={(value) => {
            setSwapped(false);
            onChange(value);
          }}
          // Qo'yib yuborilganda: oxirgi `input` hodisasi allaqachon chizilgan — props yangi qiymatda
          onRelease={(source) => onCommit?.({ priceFrom, priceTo }, { swapped: false, source })}
        />
      )}

      <p role="status" className={cn('text-caption text-info', swapped ? 'mt-2' : 'sr-only')}>
        {swapped ? t('catalog.priceSwapped') : ''}
      </p>
    </div>
  );
}

interface PriceSliderProps {
  bounds: PriceBounds;
  value: PriceValue;
  size: 'sheet' | 'aside';
  labels: { min: string; max: string };
  valueText: (value: number) => string;
  onChange: (value: PriceValue) => void;
  onRelease: (source: 'pointer' | 'key') => void;
}

/** Ikki tutqichli slayder: chekkaga qaytarilgan tutqich — o'sha tomonda chegara yo'q (filtr olib tashlanadi) */
function PriceSlider({ bounds, value, size, labels, valueText, onChange, onRelease }: PriceSliderProps) {
  const { min, max, step } = sliderScale(bounds);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const from = clamp(value.priceFrom ?? min);
  const to = clamp(value.priceTo ?? max);
  const share = (n: number) => (n - min) / (max - min);
  // Tutqich markazi chetdan 12 px dan (W − 12 px) gacha yuradi (kirish maydoni har tomonga 10 px chiqib turadi)
  const at = (part: number) => `calc(12px + (100% - 24px) * ${part.toFixed(4)})`;
  const releaseProps = { onPointerUp: () => onRelease('pointer'), onKeyUp: () => onRelease('key') };

  return (
    <div className={cn('relative h-11', size === 'sheet' ? 'mt-1.5' : 'mt-0.5')}>
      <div aria-hidden="true" className="absolute inset-x-0 top-[20.5px] h-[3px] rounded-full bg-line" />
      <div
        aria-hidden="true"
        className="absolute top-[20.5px] h-[3px] rounded-full bg-brand"
        style={{ left: at(share(from)), right: at(1 - share(to)) }}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={from}
        aria-label={labels.min}
        aria-valuetext={valueText(from)}
        onChange={(event) => {
          const next = Math.min(Number(event.target.value), to);
          onChange({ priceFrom: next <= min ? undefined : next, priceTo: value.priceTo });
        }}
        {...releaseProps}
        // Ikkalasi bir joyda qolsa — o'ng tomonda «dan» tutqichi ustida (aks holda uni surib bo'lmaydi)
        className={cn(thumbBase, thumbSize[size], from > min + (max - min) / 2 ? 'z-20' : 'z-10')}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={to}
        aria-label={labels.max}
        aria-valuetext={valueText(to)}
        onChange={(event) => {
          const next = Math.max(Number(event.target.value), from);
          onChange({ priceFrom: value.priceFrom, priceTo: next >= max ? undefined : next });
        }}
        {...releaseProps}
        className={cn(thumbBase, thumbSize[size], 'z-[15]')}
      />
    </div>
  );
}
