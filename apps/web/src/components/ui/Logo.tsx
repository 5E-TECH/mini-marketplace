import Link from 'next/link';
import { localePath, type Locale } from '@/i18n/config';
import { cn } from '@/lib/cn';

/** Vaqtinchalik logotip «nafis.» — mijozning brendi bilan almashtiriladi. */
export function Logo({ locale, className, onClick }: { locale: Locale; className?: string; onClick?: () => void }) {
  return (
    <Link
      href={localePath(locale)}
      aria-label="Nafis"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 items-center font-display text-2xl font-extrabold tracking-[-0.02em] text-ink no-underline hover:text-ink',
        className,
      )}
    >
      nafis<span className="text-sale">.</span>
    </Link>
  );
}
