import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { AvailabilityCode } from '@/lib/api/types';
import { cn } from '@/lib/cn';

const styles: Record<AvailabilityCode, { text: string; dot: string }> = {
  IN_STOCK: { text: 'text-ok', dot: 'bg-ok' },
  LOW_STOCK: { text: 'text-warn-ink', dot: 'bg-warn' },
  MADE_TO_ORDER: { text: 'text-info', dot: 'bg-info' },
  OUT_OF_STOCK: { text: 'text-out-ink', dot: 'bg-placeholder-ink' },
};

interface AvailabilityStatusProps {
  locale: Locale;
  code: AvailabilityCode;
  /** Qoldiq soni — «Mavjud — 12 dona» */
  count?: number | null;
  /** Qo'shimcha matn, masalan «7–10 kunda yetkaziladi» */
  note?: string;
  className?: string;
}

/** Mavjudlik holati: rangli nuqta va matn (detail sahifa, savat). */
export function AvailabilityStatus({ locale, code, count, note, className }: AvailabilityStatusProps) {
  const t = getT(locale);
  const parts: string[] = [t(`availability.${code}`)];
  if (count != null && count > 0 && (code === 'IN_STOCK' || code === 'LOW_STOCK'))
    parts.push(t('common.pieces', { count }));
  if (note) parts.push(note);
  return (
    <span className={cn('inline-flex items-center gap-2 text-sm font-medium', styles[code].text, className)}>
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', styles[code].dot)} />
      {parts.join(' — ')}
    </span>
  );
}
