import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Maydon ko'rinishi: oddiy holatda 1 px chegara, fokus va xatoda 2 px.
 * Ikkinchi piksel ichki soya (ring-inset) bilan chiziladi — matn surilmaydi.
 */
export function fieldClass(invalid: boolean, className?: string): string {
  return cn(
    'w-full rounded-field border bg-white text-body text-ink outline-none transition-[border-color,box-shadow] placeholder:text-muted disabled:bg-surface disabled:text-disabled',
    invalid
      ? 'border-sale ring-1 ring-sale ring-inset'
      : 'border-field focus:border-brand focus:ring-1 focus:ring-brand focus:ring-inset',
    className,
  );
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: ReactNode;
  /** Xato matni: bo'lsa maydon qizil chegarali, xabar ostida */
  error?: string | null;
  hint?: ReactNode;
}

/** Matn maydoni: yorliq, maydon, xato yoki izoh (UI-kit «Maydonlar»). */
export function TextField({ label, error, hint, id, className, ...props }: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-sm font-semibold">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        className={fieldClass(Boolean(error), 'h-12 px-3.5')}
        {...props}
      />
      {error ? (
        <span id={messageId} className="text-caption font-medium text-sale">
          {error}
        </span>
      ) : hint ? (
        <span id={messageId} className="text-caption text-muted">
          {hint}
        </span>
      ) : null}
    </div>
  );
}
