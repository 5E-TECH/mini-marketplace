import { SearchIcon } from '@/components/icons';
import { localePath, type Locale } from '@/i18n/config';
import { cn } from '@/lib/cn';

/**
 * Qidiruv maydoni: oddiy forma (`/search?q=…`), JavaScript'siz ham ishlaydi.
 * Takliflar (avtoto'ldirish) qidiruv kartasida (FE-05) qo'shiladi.
 */
export function SearchForm({ locale, label, className }: { locale: Locale; label: string; className?: string }) {
  return (
    <form
      role="search"
      action={localePath(locale, '/search')}
      method="get"
      className={cn(
        'flex h-11 min-w-0 items-center gap-2.5 rounded-field bg-surface px-3.5 text-muted',
        'focus-within:ring-2 focus-within:ring-brand',
        className,
      )}
    >
      <SearchIcon size={18} />
      <input
        type="search"
        name="q"
        required
        maxLength={100}
        enterKeyHint="search"
        autoComplete="off"
        placeholder={label}
        aria-label={label}
        className="h-full min-w-0 flex-1 bg-transparent text-body text-ink focus-visible:outline-hidden placeholder:text-muted"
      />
    </form>
  );
}
