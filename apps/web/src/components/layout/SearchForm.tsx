import { SearchBox } from '@/components/search/SearchBox';
import type { Locale } from '@/i18n/config';

/**
 * Qidiruv maydoni (sarlavha, bosh sahifa): yozish paytida takliflar (FE-05, `components/search/SearchBox`).
 * JavaScript'siz ham ishlaydi — oddiy forma (`/search?q=…`).
 */
export function SearchForm({ label, className }: { locale: Locale; label: string; className?: string }) {
  return <SearchBox label={label} className={className} />;
}
