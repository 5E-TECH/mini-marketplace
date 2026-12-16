import { Button, Select } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchCategoryOptions,
  fetchPromotionOptions,
  searchProductOptions,
  type BannerTargetType,
  type TargetOption,
} from '@/api/banners';
import { errorMessage, isAbortError } from '@/api/client';

type ListType = Exclude<BannerTargetType, 'URL'>;

const PLACEHOLDER: Record<ListType, string> = {
  PROMOTION: 'Aksiyani tanlang',
  CATEGORY: 'Kategoriyani tanlang',
  PRODUCT: 'Nomi yoki artikul boʻyicha qidiring',
};

/** Tanlangan manzil saytda ochilmasligi mumkin bo'lsa — nima uchun */
export const TARGET_NOTE_HINT: Record<ListType, (note: string) => string> = {
  PROMOTION: (note) =>
    `Aksiya holati: ${note.toLowerCase()} — banner aksiya sahifasiga olib boradi, lekin unda chegirma yoʻq`,
  // Yashirin kategoriyaga olib boradigan banner saytda chiqmaydi (API `/site/home`), ko'rsatilsa — qaytadi (a3-rv-R2)
  CATEGORY: () => 'Kategoriya saytda yashirin — banner saytda chiqmaydi. Kategoriya koʻrsatilsa, banner qaytadi',
  PRODUCT: (note) => `Mahsulot ${note.toLowerCase()} — saytda yoʻq, banner hech qayerga olib bormaydi`,
};

const PRODUCT_SEARCH_DELAY_MS = 300;

export interface TargetSelectProps {
  type: ListType;
  value?: number | null;
  onChange?(value: number | null): void;
  /** Saqlangan bannerdagi manzil ID si va nomi (ro'yxatda bo'lmasa shu nom ko'rinadi) */
  currentValue?: number | null;
  currentLabel?: string | null;
  /** Tanlangan variant (izohi bilan) — forma ogohlantirish chiqaradi */
  onOption?(option: TargetOption | null): void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

/**
 * Banner qayerga olib boradi: aksiya va kategoriya — ro'yxatdan (bir marta yuklanadi), mahsulot — qidiruv bilan
 * (`/admin/products?q=`). Saytda ochilmaydigan variant (tugagan aksiya, yashirin kategoriya, qoralama mahsulot)
 * izohi bilan ko'rsatiladi.
 */
export function TargetSelect({
  type,
  value,
  onChange,
  currentValue,
  currentLabel,
  onOption,
  id,
  ...aria
}: TargetSelectProps) {
  const [options, setOptions] = useState<TargetOption[] | null>(null);
  // Ko'rilgan hamma variantlar (izohi bilan): qidiruv natijasi o'zgarsa ham tanlangan mahsulot nomi va izohi qoladi
  const [known, setKnown] = useState<ReadonlyMap<number, TargetOption>>(() => new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<number | undefined>(undefined);

  /** So'rov; holat faqat javobdan keyin o'zgaradi (eskirgan javob — tashlanadi) */
  const request = useCallback(
    (query: string) => {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      const pending =
        type === 'PROMOTION'
          ? fetchPromotionOptions(current.signal)
          : type === 'CATEGORY'
            ? fetchCategoryOptions(current.signal)
            : searchProductOptions(query, current.signal);
      return pending.then(
        (list) => {
          if (controller.current !== current) return;
          setOptions(list);
          setKnown((previous) => {
            const next = new Map(previous);
            for (const option of list) next.set(option.value, option);
            return next;
          });
          setLoading(false);
        },
        (reason: unknown) => {
          if (isAbortError(reason) || controller.current !== current) return;
          setError(errorMessage(reason));
          setLoading(false);
        },
      );
    },
    [type],
  );

  const load = (query = '') => {
    setLoading(true);
    setError(null);
    void request(query);
  };

  useEffect(() => {
    void request('');
    return () => {
      controller.current?.abort();
      window.clearTimeout(timer.current);
    };
  }, [request]);

  const merged = useMemo(() => {
    const list = options ?? [];
    if (value && !list.some((option) => option.value === value)) {
      const fallback = known.get(value) ?? {
        value,
        label: (value === currentValue && currentLabel) || `№${value}`,
      };
      return [fallback, ...list];
    }
    return list;
  }, [options, known, value, currentValue, currentLabel]);

  const selected = useMemo(() => merged.find((option) => option.value === value) ?? null, [merged, value]);
  useEffect(() => {
    onOption?.(selected);
  }, [selected, onOption]);

  return (
    <div className="adm-bnr-target">
      <Select<number>
        id={id}
        showSearch={
          type === 'PRODUCT'
            ? {
                filterOption: false,
                onSearch: (query) => {
                  window.clearTimeout(timer.current);
                  timer.current = window.setTimeout(() => load(query), PRODUCT_SEARCH_DELAY_MS);
                },
              }
            : { optionFilterProp: 'label' }
        }
        value={value ?? undefined}
        onChange={(next) => onChange?.(next ?? null)}
        placeholder={PLACEHOLDER[type]}
        loading={loading}
        notFoundContent={loading ? 'Yuklanmoqda…' : 'Topilmadi'}
        options={merged.map((option) => ({
          value: option.value,
          label: option.note ? `${option.label} · ${option.note}` : option.label,
        }))}
        aria-invalid={aria['aria-invalid']}
        aria-describedby={aria['aria-describedby']}
        popupMatchSelectWidth
      />
      {error ? (
        <div className="adm-bnr-target__error" role="alert">
          <span>Roʻyxat yuklanmadi: {error}</span>
          <Button size="small" onClick={() => load()}>
            Qayta urinish
          </Button>
        </div>
      ) : null}
    </div>
  );
}
