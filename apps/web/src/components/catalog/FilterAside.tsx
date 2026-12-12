'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n/provider';
import { activeFilterCount, catalogHref, clearFilters, sameFilters, type CatalogFilters } from '@/lib/catalog/params';
import { useCatalog } from './CatalogContext';
import { CheckRow, TypeList } from './FilterControls';
import { PriceRange, type PriceCommit, type PriceValue } from './PriceRange';
import type { CatalogTypes, PriceBounds } from './types';

/** Slayder strelka tugmalari bilan surilsa — har bosishda emas, to'xtagandan keyin qo'llanadi */
const KEY_COMMIT_DELAY_MS = 400;

const legend = 'mb-2.5 p-0 font-display text-base font-bold';

/**
 * Desktop filtr paneli (≥ 900 px, maketdagi chap ustun): «Turi», narx, «Faqat mavjudlar», «Faqat
 * aksiyadagilar», «Filtrlarni tozalash». Har o'zgarish darhol qo'llanadi (URL va natija yangilanadi).
 */
export function FilterAside({
  types,
  priceBounds,
  className,
}: {
  types: CatalogTypes;
  priceBounds: PriceBounds | null;
  className?: string;
}) {
  const t = useT();
  const { filters, apply } = useCatalog();
  return (
    <aside aria-label={t('catalog.filters')} className={className}>
      <div className="flex flex-col gap-6">
        {types.options.length > 0 && (
          <fieldset className="m-0 border-0 p-0">
            <legend className={legend}>{t('catalog.types')}</legend>
            <TypeList
              allLabel={t('catalog.all')}
              allHref={catalogHref(types.all.path, filters)}
              options={types.options}
              selected={types.selected}
              hrefOf={(option) => catalogHref(option.path, filters)}
            />
          </fieldset>
        )}

        <fieldset className="m-0 border-0 border-t border-line-soft p-0 pt-5 first:border-t-0 first:pt-0">
          <legend className={`${legend} float-left w-full`}>{t('catalog.price')}</legend>
          <div className="clear-left">
            <AsidePrice bounds={priceBounds} />
          </div>
        </fieldset>

        <div className="flex flex-col border-t border-line-soft pt-3.5">
          <CheckRow
            label={t('catalog.inStock')}
            checked={Boolean(filters.inStock)}
            onChange={(checked) => apply({ ...filters, inStock: checked || undefined })}
          />
          <CheckRow
            label={t('catalog.onSale')}
            checked={Boolean(filters.onSale)}
            onChange={(checked) => apply({ ...filters, onSale: checked || undefined })}
          />
        </div>

        <Button
          variant="secondary"
          size="md"
          disabled={activeFilterCount(filters) === 0}
          onClick={() => apply(clearFilters(filters))}
          className="border border-field bg-white hover:bg-surface"
        >
          {t('catalog.clearFilters')}
        </Button>
      </div>
    </aside>
  );
}

const priceKey = (value: PriceValue) => `${value.priceFrom ?? ''}-${value.priceTo ?? ''}`;

/**
 * Narx: yozilgan qiymat shu yerda turadi. O'zgartirilgan maydondan chiqilganda (Enter) yoki slayder qo'yib
 * yuborilganda darhol qo'llanadi, strelkalar bilan surilsa — to'xtagandan keyin (oxirgi tanlov bilan, oraliqdagi
 * boshqa filtr yo'qolmaydi). URL'dagi narx boshqa joydan o'zgarsa (chip ×, «Orqaga», «Oldinga», «Tozalash») —
 * maydonlar va slayder URL'ga tenglashadi, fokus maydonda qolgan bo'lsa ham (keyin maydondan chiqish eski qiymatni
 * qayta qo'llamaydi). Faqat mijoz narx maydoniga yozib turganda (qo'llanmagan o'zgarish bor) — yo'q: yozilgan raqam
 * va fokus yo'qolmaydi.
 */
function AsidePrice({ bounds }: { bounds: PriceBounds | null }) {
  const { filters, apply } = useCatalog();
  const fromUrl: PriceValue = { priceFrom: filters.priceFrom, priceTo: filters.priceTo };
  const [price, setPrice] = useState<PriceValue>(fromUrl);
  const [synced, setSynced] = useState(priceKey(fromUrl));
  // Oxirgi qo'llangan yoki URL'dan olingan narx: maydonlar undan farq qilsa — mijoz yozib turibdi
  const [settled, setSettled] = useState(priceKey(fromUrl));
  // Tashqaridan o'zgarganda maydonlar (va «joyini almashtirdik» xabari) yangidan boshlanadi
  const [version, setVersion] = useState(0);
  if (priceKey(fromUrl) !== synced && priceKey(price) === settled) {
    setSynced(priceKey(fromUrl));
    setSettled(priceKey(fromUrl));
    if (priceKey(price) !== priceKey(fromUrl)) {
      setPrice(fromUrl);
      setVersion((current) => current + 1);
    }
  }

  const latest = useRef(filters);
  useEffect(() => {
    latest.current = filters;
  });
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const applyPrice = (value: PriceValue, base: CatalogFilters) => {
    const next = { ...base, priceFrom: value.priceFrom, priceTo: value.priceTo };
    if (!sameFilters(next, base)) apply(next);
  };

  const commit = (value: PriceValue, { source }: PriceCommit) => {
    window.clearTimeout(timer.current);
    setSettled(priceKey(value));
    if (source === 'key')
      timer.current = window.setTimeout(() => applyPrice(value, latest.current), KEY_COMMIT_DELAY_MS);
    else applyPrice(value, filters);
  };

  return (
    <PriceRange
      resetKey={version}
      size="aside"
      priceFrom={price.priceFrom}
      priceTo={price.priceTo}
      bounds={bounds}
      onChange={setPrice}
      onCommit={commit}
    />
  );
}
