import { Button, Checkbox, Input, Select, type ButtonProps, type InputRef } from 'antd';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useHref, useLinkClickHandler } from 'react-router';
import {
  fetchCategoryTree,
  PRODUCT_SORTS,
  STOCK_FILTERS,
  type CategoryNode,
  type ProductSort,
  type ProductStatus,
  type StatusCounts,
  type StockFilter,
} from '@/api/products';
import { formatNumber, SORT_LABEL, STATUS_CHIP_LABEL, STATUS_LABEL, STOCK_FILTER_LABEL } from './format';
import { SearchIcon } from './icons';
import { MAX_QUERY_LENGTH, type ListState } from './list-query';

/** Tugma ko'rinishidagi havola: yangi oynada ochish ham ishlaydi, oddiy bosishda — ilova ichida o'tish */
export function LinkButton({ to, ...props }: Omit<ButtonProps, 'href' | 'onClick'> & { to: string }) {
  const href = useHref(to);
  const onClick = useLinkClickHandler<HTMLElement>(to);
  return <Button {...props} href={href} onClick={(event: MouseEvent<HTMLElement>) => onClick(event)} />;
}

// --- qidiruv --------------------------------------------------------------------

export const SEARCH_DEBOUNCE_MS = 350;

interface SearchBoxProps {
  /** URL'dagi qiymat */
  value: string;
  onSearch(value: string): void;
  placeholder: string;
  label: string;
  /** Telefonda: Enter → klaviatura yopiladi, natija ostida ko'rinib turadi */
  mobile: boolean;
}

/**
 * Nom yoki artikul bo'yicha qidiruv: yozish to'xtagach 350 ms da, Enter bilan darhol.
 * Natija kelguncha eski ro'yxat joyida qoladi (telefonda klaviatura ochiq bo'lsa ham ro'yxat ko'rinadi).
 */
export function SearchBox({ value, onSearch, placeholder, label, mobile }: SearchBoxProps) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  const input = useRef<InputRef>(null);

  // URL tashqaridan o'zgarsa («Orqaga», «Tozalash») — maydon ham yangilanadi; o'zimiz yuborgan qiymat yozilayotgan matnni bosmaydi
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setText(value);
  }, [value]);

  const submit = (next: string) => {
    const trimmed = next.trim().slice(0, MAX_QUERY_LENGTH);
    if (trimmed === sent.current.trim()) return;
    sent.current = trimmed;
    onSearch(trimmed);
  };

  // Faqat matn o'zgarganda taymer qayta qo'yiladi
  const submitLater = useEffectEvent((next: string) => submit(next));
  useEffect(() => {
    const timer = window.setTimeout(() => submitLater(text), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  return (
    <Input
      ref={input}
      type="search"
      className="adm-pl-search"
      value={text}
      allowClear
      maxLength={MAX_QUERY_LENGTH}
      prefix={<SearchIcon size={mobile ? 18 : 16} />}
      placeholder={placeholder}
      aria-label={label}
      enterKeyHint="search"
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => {
        setText(event.target.value);
        // Tozalash (×) — kutmasdan
        if (event.target.value === '') submit('');
      }}
      onPressEnter={() => {
        submit(text);
        if (mobile) input.current?.blur();
      }}
    />
  );
}

// --- holat tablari ----------------------------------------------------------------

type StatusKey = ProductStatus | 'all';
const STATUS_KEYS: readonly StatusKey[] = ['all', 'PUBLISHED', 'DRAFT', 'HIDDEN'];

interface StatusSwitchProps {
  value: ProductStatus | undefined;
  counts: StatusCounts | undefined;
  onChange(status: ProductStatus | undefined): void;
  /** Ro'yxat bloki (`aria-controls`) */
  controls: string;
}

const statusOf = (key: StatusKey) => (key === 'all' ? undefined : key);
const count = (counts: StatusCounts | undefined, key: StatusKey) =>
  counts ? <span className="adm-pl-count">{formatNumber(counts[key])}</span> : null;

/** Kompyuter: «Hammasi 48 · Nashr etilgan 41 · Qoralama 4 · Yashirilgan 3» (maket: AdminProducts) */
export function StatusTabs({ value, counts, onChange, controls }: StatusSwitchProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = STATUS_KEYS.findIndex((key) => statusOf(key) === value);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = STATUS_KEYS.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : event.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
  };

  return (
    <div role="tablist" aria-label="Holat boʻyicha" className="adm-pl-tabs">
      {STATUS_KEYS.map((key, index) => (
        <button
          key={key}
          ref={(element) => {
            refs.current[index] = element;
          }}
          type="button"
          role="tab"
          aria-selected={index === active}
          aria-controls={controls}
          tabIndex={index === active ? 0 : -1}
          className="adm-pl-tab"
          onClick={() => onChange(statusOf(key))}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {key === 'all' ? 'Hammasi' : STATUS_LABEL[key]} {count(counts, key)}
        </button>
      ))}
    </div>
  );
}

/** Telefon: chiplar (maket: AdminMobileProducts) */
export function StatusChips({ value, counts, onChange, controls }: StatusSwitchProps) {
  return (
    <div role="group" aria-label="Holat boʻyicha" className="adm-pl-chips">
      {STATUS_KEYS.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={statusOf(key) === value}
          aria-controls={controls}
          className="adm-pl-chip"
          onClick={() => onChange(statusOf(key))}
        >
          {key === 'all' ? 'Hammasi' : STATUS_CHIP_LABEL[key]} {count(counts, key)}
        </button>
      ))}
    </div>
  );
}

// --- filtrlar ---------------------------------------------------------------------

export interface CategoryOption {
  value: number;
  label: string;
}

function flatten(tree: CategoryNode[]): CategoryOption[] {
  return tree.flatMap((parent) => [
    { value: parent.id, label: parent.nameUz },
    ...parent.children.map((child) => ({ value: child.id, label: `${parent.nameUz} › ${child.nameUz}` })),
  ]);
}

/** Kategoriyalar (filtr va «Kategoriyaga koʻchirish»). Yuklanmasa — bo'sh ro'yxat, filtr ishlayveradi. */
export function useCategoryOptions(): CategoryOption[] {
  const [options, setOptions] = useState<CategoryOption[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetchCategoryTree(controller.signal).then(
      (tree) => setOptions(flatten(tree)),
      () => undefined,
    );
    return () => controller.abort();
  }, []);
  return options;
}

const stockOptions = [
  { value: '', label: 'Qoldiq: hammasi' },
  ...STOCK_FILTERS.map((value) => ({ value, label: STOCK_FILTER_LABEL[value] })),
];
const sortOptions = PRODUCT_SORTS.map((value) => ({ value, label: SORT_LABEL[value] }));

interface FilterControlsProps {
  state: ListState;
  categories: CategoryOption[];
  onChange(patch: Partial<ListState>): void;
  /** Telefondagi panelda — ustma-ust, yorliqlar bilan */
  stacked?: boolean;
}

/** Kategoriya, qoldiq, «Aksiyadagilar», saralash */
export function FilterControls({ state, categories, onChange, stacked = false }: FilterControlsProps) {
  const field = (label: string, control: ReactNode) =>
    stacked ? (
      <label className="adm-pl-field">
        <span className="adm-pl-field__label">{label}</span>
        {control}
      </label>
    ) : (
      control
    );
  return (
    <>
      {field(
        'Kategoriya',
        <Select<number>
          className="adm-pl-select adm-pl-select--category"
          aria-label="Kategoriya"
          placeholder="Barcha kategoriyalar"
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          options={categories}
          value={state.categoryId}
          onChange={(categoryId) => onChange({ categoryId })}
          popupMatchSelectWidth={false}
        />,
      )}
      {field(
        'Qoldiq',
        <Select<StockFilter | ''>
          className="adm-pl-select"
          aria-label="Qoldiq"
          options={stockOptions}
          value={state.stock ?? ''}
          onChange={(stock) => onChange({ stock: stock || undefined })}
          popupMatchSelectWidth={false}
        />,
      )}
      {field(
        'Saralash',
        <Select<ProductSort>
          className="adm-pl-select"
          aria-label="Saralash"
          options={sortOptions}
          value={state.sort}
          onChange={(sort) => onChange({ sort })}
          popupMatchSelectWidth={false}
        />,
      )}
      <Checkbox
        className="adm-pl-sale"
        checked={state.onSale}
        onChange={(event) => onChange({ onSale: event.target.checked })}
      >
        Aksiyadagilar
      </Checkbox>
    </>
  );
}
