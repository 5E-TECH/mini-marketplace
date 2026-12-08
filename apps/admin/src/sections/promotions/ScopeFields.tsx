import { Button } from 'antd';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { isAbortError } from '@/api/client';
import { fetchProduct, type ProductListItem } from '@/api/products';
import type { DiscountType, PromotionScope } from '@/api/promotions';
import { formatNumber, SCOPE_HINT, SCOPE_LABEL, TYPE_LABEL } from './format';
import { CloseIcon, PlusIcon } from './icons';
import type { CategoryCatalog } from './parts';
import { CategoryPicker, ProductPicker } from './Pickers';

// --- chegirma turi ------------------------------------------------------------------------------

const TYPES: readonly DiscountType[] = ['PERCENT', 'AMOUNT', 'FIXED_PRICE'];

interface TypeSwitchProps {
  id?: string;
  value?: DiscountType;
  onChange?(value: DiscountType): void;
}

/** «Foiz · Qatʼiy summa · Yangi narx» (maket: kulrang fonda oq tanlangan tugma) */
export function TypeSwitch({ id, value = 'PERCENT', onChange }: TypeSwitchProps) {
  return (
    <div id={id} role="group" aria-label="Chegirma turi" className="adm-promo-segment">
      {TYPES.map((type) => (
        <button
          key={type}
          type="button"
          aria-pressed={type === value}
          className="adm-promo-segment__btn"
          onClick={() => onChange?.(type)}
        >
          {TYPE_LABEL[type]}
        </button>
      ))}
    </div>
  );
}

// --- qamrov ------------------------------------------------------------------------------------

const SCOPES: readonly PromotionScope[] = ['PRODUCTS', 'CATEGORIES', 'ALL'];

interface ScopeCardsProps {
  id?: string;
  value?: PromotionScope;
  onChange?(value: PromotionScope): void;
}

/** «Tanlangan mahsulotlar · Kategoriyalar · Barcha mahsulotlar» — radio guruh (strelkalar bilan) */
export function ScopeCards({ id, value = 'PRODUCTS', onChange }: ScopeCardsProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = SCOPES.length - 1;
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const next = index + step < 0 ? last : index + step > last ? 0 : index + step;
    refs.current[next]?.focus();
    const scope = SCOPES[next];
    if (scope) onChange?.(scope);
  };
  return (
    <div id={id} role="radiogroup" aria-label="Qamrov" className="adm-promo-scopes">
      {SCOPES.map((scope, index) => (
        <button
          key={scope}
          ref={(element) => {
            refs.current[index] = element;
          }}
          type="button"
          role="radio"
          aria-checked={scope === value}
          tabIndex={scope === value ? 0 : -1}
          className="adm-promo-scope"
          onClick={() => onChange?.(scope)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          <span className="adm-promo-scope__label">{SCOPE_LABEL[scope]}</span>
          <span className="adm-promo-scope__hint">{SCOPE_HINT[scope]}</span>
        </button>
      ))}
    </div>
  );
}

// --- chiplar -----------------------------------------------------------------------------------

/** Ko'pi bilan shuncha chip ko'rsatiladi (qolgani — «yana N ta») */
const MAX_CHIPS = 20;
const PARALLEL = 3;

function Chip({ label, onRemove }: { label: string; onRemove(): void }) {
  return (
    <span className="adm-promo-chip">
      <span className="adm-promo-chip__label">{label}</span>
      <button
        type="button"
        className="adm-promo-chip__remove"
        aria-label={`Olib tashlash: ${label}`}
        onClick={onRemove}
      >
        <CloseIcon size={12} />
      </button>
    </span>
  );
}

/**
 * Tanlangan mahsulotlar nomlari: ro'yxatdan tanlanganlari darhol, «Chegirma berish» yoki tahrirlashdan
 * kelganlari — `GET /admin/products/:id` bilan (faqat ko'rinadigan chiplar uchun).
 */
function useProductNames(ids: readonly number[]) {
  const [names, setNames] = useState<ReadonlyMap<number, string | null>>(new Map());
  const missingKey = ids
    .slice(0, MAX_CHIPS)
    .filter((id) => !names.has(id))
    .join(',');

  useEffect(() => {
    if (!missingKey) return;
    const controller = new AbortController();
    const queue = missingKey.split(',').map(Number);
    const save = (id: number, name: string | null) => setNames((previous) => new Map(previous).set(id, name));
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined && !controller.signal.aborted; id = queue.shift()) {
        try {
          const product = await fetchProduct(id, controller.signal);
          save(id, product.nameUz);
        } catch (reason) {
          if (controller.signal.aborted || isAbortError(reason)) return;
          save(id, null);
        }
      }
    };
    for (let index = 0; index < PARALLEL; index++) void worker();
    return () => controller.abort();
  }, [missingKey]);

  return {
    label: (id: number) => {
      const name = names.get(id);
      return name === undefined ? `#${id}` : name === null ? `#${id} (topilmadi)` : name;
    },
    remember: (items: ProductListItem[]) =>
      setNames((previous) => {
        const next = new Map(previous);
        for (const item of items) next.set(item.id, item.nameUz);
        return next;
      }),
  };
}

interface ProductSelectionProps {
  id?: string;
  value?: number[];
  onChange?(value: number[]): void;
}

/** Tanlangan mahsulotlar: chiplar, «Mahsulot qoʻshish», ko'p bo'lsa «yana N ta» va «Hammasini olib tashlash» */
export function ProductSelection({ id, value = [], onChange }: ProductSelectionProps) {
  const [open, setOpen] = useState(false);
  // Har ochilishda oyna toza holatdan (qidiruv, belgilanganlar) — yangi `key`
  const [session, setSession] = useState(0);
  const names = useProductNames(value);
  const hidden = value.length - Math.min(value.length, MAX_CHIPS);
  return (
    <div className="adm-promo-chips">
      <span className="sr-only" aria-live="polite">
        {value.length ? `Tanlangan: ${formatNumber(value.length)} ta mahsulot` : 'Mahsulot tanlanmagan'}
      </span>
      {value.slice(0, MAX_CHIPS).map((productId) => (
        <Chip
          key={productId}
          label={names.label(productId)}
          onRemove={() => onChange?.(value.filter((item) => item !== productId))}
        />
      ))}
      {hidden > 0 ? <span className="adm-promo-chips__more">yana {formatNumber(hidden)} ta</span> : null}
      <button
        id={id}
        type="button"
        className="adm-promo-add"
        onClick={() => {
          setSession((value) => value + 1);
          setOpen(true);
        }}
      >
        <PlusIcon size={14} />
        Mahsulot qoʻshish
      </button>
      {value.length > 1 ? (
        <Button type="link" size="small" className="adm-promo-chips__clear" onClick={() => onChange?.([])}>
          Hammasini olib tashlash
        </Button>
      ) : null}
      <ProductPicker
        key={session}
        open={open}
        selected={value}
        onClose={() => setOpen(false)}
        onAdd={(items) => {
          names.remember(items);
          const known = new Set(value);
          onChange?.([...value, ...items.map((item) => item.id).filter((item) => !known.has(item))]);
        }}
      />
    </div>
  );
}

interface CategorySelectionProps {
  id?: string;
  value?: number[];
  onChange?(value: number[]): void;
  catalog: CategoryCatalog;
}

/** Tanlangan kategoriyalar: chiplar va «Kategoriya qoʻshish» (ota kategoriya — ichidagilari bilan) */
export function CategorySelection({ id, value = [], onChange, catalog }: CategorySelectionProps) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const label = (categoryId: number) => catalog.byId.get(categoryId)?.label ?? `#${categoryId}`;
  return (
    <div className="adm-promo-chips">
      <span className="sr-only" aria-live="polite">
        {value.length ? `Tanlangan: ${formatNumber(value.length)} ta kategoriya` : 'Kategoriya tanlanmagan'}
      </span>
      {value.map((categoryId) => (
        <Chip
          key={categoryId}
          label={label(categoryId)}
          onRemove={() => onChange?.(value.filter((item) => item !== categoryId))}
        />
      ))}
      <button
        id={id}
        type="button"
        className="adm-promo-add"
        onClick={() => {
          setSession((value) => value + 1);
          setOpen(true);
        }}
      >
        <PlusIcon size={14} />
        Kategoriya qoʻshish
      </button>
      <CategoryPicker
        key={session}
        open={open}
        value={value}
        catalog={catalog}
        onClose={() => setOpen(false)}
        onSave={(ids) => onChange?.(ids)}
      />
    </div>
  );
}
