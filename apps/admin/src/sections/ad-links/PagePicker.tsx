import { Button, Select } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchCategoryPages, fetchPromotionPages, searchProductPages, type PageOption } from '@/api/ad-links';
import { errorMessage, isAbortError } from '@/api/client';

import type { PageKind } from './paths';

export type { PageKind } from './paths';

/** «Qaysi sahifaga»: mahsulot (buyurtma yoki mahsulot sahifasi), kategoriya, aksiya, bosh sahifa */
export type ListKind = Exclude<PageKind, 'HOME'>;

export const PAGE_KINDS: readonly { value: PageKind; label: string }[] = [
  { value: 'PRODUCT', label: 'Mahsulot' },
  { value: 'CATEGORY', label: 'Kategoriya' },
  { value: 'PROMOTION', label: 'Aksiya' },
  { value: 'HOME', label: 'Bosh sahifa' },
];

export const LIST_LABEL: Record<ListKind, string> = {
  PRODUCT: 'Mahsulot',
  CATEGORY: 'Kategoriya',
  PROMOTION: 'Aksiya',
};

const PLACEHOLDER: Record<ListKind, string> = {
  PRODUCT: 'Nomi yoki artikul boʻyicha qidiring',
  CATEGORY: 'Kategoriyani tanlang',
  PROMOTION: 'Aksiyani tanlang',
};

const SEARCH_DELAY_MS = 300;

interface PageSelectProps {
  kind: ListKind;
  value: PageOption | null;
  onChange(option: PageOption | null): void;
  id: string;
  'aria-describedby'?: string;
}

/**
 * Mahsulot — qidiruv bilan (`/admin/products?q=`), kategoriya va aksiya — ro'yxatdan (bir marta yuklanadi).
 * Saytda ochilmaydigan variant (qoralama, yashirin, tugagan) izohi bilan; tayyorlik tekshiruvi sababini aytadi.
 */
export function PageSelect({ kind, value, onChange, id, ...aria }: PageSelectProps) {
  const [options, setOptions] = useState<PageOption[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<number | undefined>(undefined);

  /** Eskirgan javob tashlanadi — holat faqat oxirgi so'rovdan */
  const request = useCallback(
    (query: string) => {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      const pending =
        kind === 'PRODUCT'
          ? searchProductPages(query, current.signal)
          : kind === 'CATEGORY'
            ? fetchCategoryPages(current.signal)
            : fetchPromotionPages(current.signal);
      pending.then(
        (list) => {
          if (controller.current !== current) return;
          setOptions(list);
          setLoading(false);
        },
        (reason: unknown) => {
          if (isAbortError(reason) || controller.current !== current) return;
          setError(errorMessage(reason));
          setLoading(false);
        },
      );
    },
    [kind],
  );

  const load = (query = '') => {
    setLoading(true);
    setError(null);
    request(query);
  };

  useEffect(() => {
    request('');
    return () => {
      controller.current?.abort();
      window.clearTimeout(timer.current);
    };
  }, [request]);

  // Tanlangan variant qidiruv natijasida bo'lmasa ham ko'rinib turadi
  const merged = useMemo(() => {
    const list = options ?? [];
    return value && !list.some((option) => option.id === value.id) ? [value, ...list] : list;
  }, [options, value]);

  return (
    <div className="adm-al-picker">
      <Select<number>
        id={id}
        showSearch={
          kind === 'PRODUCT'
            ? {
                filterOption: false,
                onSearch: (query) => {
                  window.clearTimeout(timer.current);
                  timer.current = window.setTimeout(() => load(query), SEARCH_DELAY_MS);
                },
              }
            : { optionFilterProp: 'label' }
        }
        value={value?.id}
        onChange={(next) => onChange(merged.find((option) => option.id === next) ?? null)}
        placeholder={PLACEHOLDER[kind]}
        loading={loading}
        notFoundContent={loading ? 'Yuklanmoqda…' : 'Topilmadi'}
        options={merged.map((option) => ({
          value: option.id,
          label: option.note ? `${option.label} · ${option.note}` : option.label,
        }))}
        aria-describedby={aria['aria-describedby']}
        popupMatchSelectWidth
      />
      {error ? (
        <div className="adm-al-picker__error" role="alert">
          <span>Roʻyxat yuklanmadi: {error}</span>
          <Button size="small" onClick={() => load()}>
            Qayta urinish
          </Button>
        </div>
      ) : null}
    </div>
  );
}
