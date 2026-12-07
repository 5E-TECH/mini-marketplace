import type { Locale } from '@/i18n/config';
import type { MessageKey, Translate } from '@/i18n/translator';
import { formatNumber, pluralForm, type PluralForm } from '@/lib/format';
import type { CatalogFilters, FilterKey } from './params';

type PluralKeys = Record<PluralForm, MessageKey>;

const plural = (prefix: 'catalog.count' | 'catalog.filterCount' | 'catalog.show'): PluralKeys => ({
  one: `${prefix}.one`,
  few: `${prefix}.few`,
  many: `${prefix}.many`,
});

const COUNT = plural('catalog.count');
const FILTER_COUNT = plural('catalog.filterCount');
const SHOW = plural('catalog.show');

/** «28 ta mahsulot» / «28 товаров» */
export function productCountLabel(count: number, locale: Locale, t: Translate): string {
  return t(COUNT[pluralForm(locale, count)], { count: formatNumber(count) });
}

/** «2 ta filtr tanlangan» / «Выбрано 2 фильтра» — ekran o'quvchi uchun */
export function filterCountLabel(count: number, locale: Locale, t: Translate): string {
  return t(FILTER_COUNT[pluralForm(locale, count)], { count });
}

/** Filtr oynasidagi tugma: «28 ta mahsulotni koʻrsatish»; son noma'lum — «Koʻrsatish»; 0 — «Mahsulot topilmadi» */
export function showButtonLabel(count: number | null, locale: Locale, t: Translate): string {
  if (count === null) return t('catalog.showAll');
  if (count === 0) return t('catalog.showNone');
  return t(SHOW[pluralForm(locale, count)], { count: formatNumber(count) });
}

const isThousands = (value: number) => value >= 1000 && value % 1000 === 0 && value < 1_000_000;

/**
 * Narx chipi: «100–600 ming soʻm» (ikkalasi ham butun ming bo'lsa), aks holda «150 500–600 000 soʻm»;
 * bitta chegara — «100 ming soʻmdan» / «600 ming soʻmgacha».
 */
export function priceChipLabel(from: number | undefined, to: number | undefined, t: Translate): string {
  const values = [from, to].filter((value): value is number => value !== undefined);
  const short = values.length > 0 && values.every(isThousands);
  const fmt = (value: number) => (short ? formatNumber(value / 1000) : formatNumber(value));
  if (from !== undefined && to !== undefined) {
    return t(short ? 'catalog.chip.priceRangeThousands' : 'catalog.chip.priceRange', { from: fmt(from), to: fmt(to) });
  }
  if (from !== undefined)
    return t(short ? 'catalog.chip.priceFromThousands' : 'catalog.chip.priceFrom', { from: fmt(from) });
  if (to !== undefined) return t(short ? 'catalog.chip.priceToThousands' : 'catalog.chip.priceTo', { to: fmt(to) });
  return '';
}

export interface FilterChip {
  key: FilterKey;
  label: string;
}

/** Tanlangan filtrlar chiplari — URL'dagi tartibda (narx, mavjud, aksiyada, …) */
export function filterChips(filters: CatalogFilters, t: Translate): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.priceFrom !== undefined || filters.priceTo !== undefined) {
    chips.push({ key: 'price', label: priceChipLabel(filters.priceFrom, filters.priceTo, t) });
  }
  if (filters.inStock) chips.push({ key: 'inStock', label: t('catalog.chip.inStock') });
  if (filters.onSale) chips.push({ key: 'onSale', label: t('catalog.chip.onSale') });
  if (filters.isNew) chips.push({ key: 'isNew', label: t('catalog.chip.isNew') });
  if (filters.isHit) chips.push({ key: 'isHit', label: t('catalog.chip.isHit') });
  if (filters.promotion !== undefined) chips.push({ key: 'promotion', label: t('catalog.chip.promotion') });
  return chips;
}
