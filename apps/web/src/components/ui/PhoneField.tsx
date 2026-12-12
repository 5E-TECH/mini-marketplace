'use client';

import { useId, useLayoutEffect, useRef, type ChangeEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { formatPhoneDigits, parsePhoneInput } from '@/lib/phone';

interface PhoneFieldProps {
  label: ReactNode;
  /** Faqat raqamlar, +998 siz: «901234567» */
  value: string;
  onChange: (digits: string) => void;
  error?: string | null;
  name?: string;
  id?: string;
  required?: boolean;
  onBlur?: () => void;
  className?: string;
}

/** Niqoblangan matnda `digits` ta raqamdan keyingi joy: «90 172|» → 5 raqam → 6-belgi */
function positionAfterDigits(text: string, digits: number): number {
  let pos = 0;
  let left = digits;
  while (pos < text.length && left > 0) {
    if (/\d/.test(text.charAt(pos))) left -= 1;
    pos += 1;
  }
  return pos;
}

/**
 * Telefon maydoni: «+998» qo'shimchasi va «90 123 45 67» niqobi (raqam klaviaturasi ochiladi).
 * O'rtadagi raqamni tuzatsa kursor o'sha joyda qoladi; bo'shliqdan keyin Backspace undan oldingi raqamni o'chiradi.
 * Mijoz raqamni odatdagidek 998 yoki +998 bilan tugmama-tugma yozsa ham (nusxalab qo'yganidek) to'g'ri raqam chiqadi:
 * 10-raqamda mamlakat kodi olib tashlanadi (`parsePhoneInput`).
 */
export function PhoneField({ label, value, onChange, error, name, id, required, onBlur, className }: PhoneFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  const inputRef = useRef<HTMLInputElement>(null);
  // Kursor oldidagi raqamlar soni: niqob qayta chizilgandan keyin kursor shu raqamdan keyin qo'yiladi
  const caretDigits = useRef<number | null>(null);

  const placeCaret = () => {
    const input = inputRef.current;
    const digits = caretDigits.current;
    if (digits === null || !input) return;
    caretDigits.current = null;
    if (document.activeElement !== input) return;
    const pos = positionAfterDigits(input.value, digits);
    input.setSelectionRange(pos, pos);
  };

  // Qiymat o'zgarib qayta chizilganda
  useLayoutEffect(placeCaret);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    const caret = event.target.selectionStart ?? raw.length;
    // Oldidagi 998 yoki 8 olib tashlansa (nusxalangan yoki 998 bilan terilgan raqam) — kursor shuncha raqam chapga
    const parsed = parsePhoneInput(raw);
    let before = Math.max(0, raw.slice(0, caret).replace(/\D/g, '').length - parsed.prefix);
    let next = parsed.digits;
    const inputType = (event.nativeEvent as InputEvent).inputType;

    if (next === value) {
      // Faqat bo'shliq o'chdi — foydalanuvchi aslida yonidagi raqamni o'chirmoqchi
      if (inputType === 'deleteContentBackward' && before > 0) {
        next = value.slice(0, before - 1) + value.slice(before);
        before -= 1;
      } else if (inputType === 'deleteContentForward') {
        next = value.slice(0, before) + value.slice(before + 1);
      }
    }
    caretDigits.current = Math.min(before, next.length);
    onChange(next);
    // Qiymat o'zgarmasa (harf yozildi) React eski matnni qaytaradi — kursor shundan keyin qo'yiladi
    queueMicrotask(placeCaret);
  };

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-sm font-semibold">
        {label}
      </label>
      {/*
        2 px chegara: 1 px border + tashqi 1 px ring. Ichki (inset) soya «+998» bo'lagining foni ostida
        qolib ketadi, tashqisi esa butun maydon atrofida ko'rinadi.
      */}
      <span
        className={cn(
          'flex h-12 items-stretch overflow-hidden rounded-field border bg-white transition-[border-color,box-shadow]',
          error
            ? 'border-sale ring-1 ring-sale'
            : 'border-field focus-within:border-brand focus-within:ring-1 focus-within:ring-brand',
        )}
      >
        <span
          className="flex items-center border-r border-field bg-surface px-3 text-body font-medium"
          aria-hidden="true"
        >
          +998
        </span>
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="90 123 45 67"
          required={required}
          value={formatPhoneDigits(value)}
          onChange={handleChange}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? messageId : undefined}
          className="min-w-0 flex-1 bg-transparent px-3 text-body text-ink outline-none placeholder:text-muted"
        />
      </span>
      {error && (
        <span id={messageId} className="text-caption font-medium text-sale">
          {error}
        </span>
      )}
    </div>
  );
}
