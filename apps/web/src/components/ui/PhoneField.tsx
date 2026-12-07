'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { formatPhoneDigits, phoneDigits } from '@/lib/phone';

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

/** Telefon maydoni: «+998» qo'shimchasi va «90 123 45 67» niqobi (raqam klaviaturasi ochiladi). */
export function PhoneField({ label, value, onChange, error, name, id, required, onBlur, className }: PhoneFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-sm font-semibold">
        {label}
      </label>
      <span
        className={cn(
          'flex h-12 items-stretch overflow-hidden rounded-field border bg-white transition-[border-color,box-shadow]',
          error
            ? 'border-sale ring-1 ring-sale ring-inset'
            : 'border-field focus-within:border-brand focus-within:ring-1 focus-within:ring-brand focus-within:ring-inset',
        )}
      >
        <span
          className="flex items-center border-r border-field bg-surface px-3 text-body font-medium"
          aria-hidden="true"
        >
          +998
        </span>
        <input
          id={inputId}
          name={name}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="90 123 45 67"
          required={required}
          value={formatPhoneDigits(value)}
          onChange={(event) => onChange(phoneDigits(event.target.value))}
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
