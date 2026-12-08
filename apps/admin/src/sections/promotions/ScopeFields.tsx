import { Button } from 'antd';
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { fetchProduct, type ProductListItem } from '@/api/products';
import type { DiscountType, PromotionScope } from '@/api/promotions';
import { formatNumber, SCOPE_HINT, SCOPE_LABEL, TYPE_LABEL } from './format';
import { CloseIcon, PlusIcon } from './icons';
import { useLazyValues, type CategoryCatalog } from './parts';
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

/** Avval shuncha chip ko'rsatiladi; «yana N ta» bosilsa — yana shuncha (nomlari ko'ringanlari uchun so'raladi) */
const MAX_CHIPS = 20;
const MORE_CHIPS = 100;
const PARALLEL = 3;

function Chip({ id, label, onRemove }: { id: number; label: string; onRemove(): void }) {
  return (
    <span className="adm-promo-chip">
      <span className="adm-promo-chip__label">{label}</span>
      <button
        type="button"
        className="adm-promo-chip__remove"
        data-chip={id}
        aria-label={`Olib tashlash: ${label}`}
        onClick={onRemove}
      >
        <CloseIcon size={12} />
      </button>
    </span>
  );
}

/**
 * Bosilgan tugma yo'qolganda (chip ×, «Hammasini olib tashlash», «yana N ta») fokus `<body>` ga tushmasin:
 * keyingi (yoki oldingi) chip ×, bo'lmasa «qoʻshish» tugmasi.
 */
function useChipFocus(): {
  list: RefObject<HTMLDivElement | null>;
  add: RefObject<HTMLButtonElement | null>;
  focusLater(chip: number | undefined): void;
} {
  const list = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  /** Bosilgan tugma qaysi chipga fokus berishni so'radi — o'zgarish chizilgach bajariladi */
  const target = useRef<{ chip: number | undefined } | null>(null);
  // Har chizishdan keyin (deps yo'q): chiplar o'zgargan chizishda so'rov bajariladi
  useEffect(() => {
    const request = target.current;
    if (!request) return;
    target.current = null;
    const chip =
      request.chip === undefined ? null : list.current?.querySelector<HTMLElement>(`[data-chip="${request.chip}"]`);
    (chip ?? add.current)?.focus();
  });
  return {
    list,
    add,
    focusLater: (chip) => {
      target.current = { chip };
    },
  };
}

/** Chip olib tashlangach fokus — keyingisiga, oxirgisi bo'lsa oldingisiga */
const neighbour = (ids: readonly number[], index: number) => ids[index + 1] ?? ids[index - 1];

const loadProductName = (key: string, signal: AbortSignal) =>
  fetchProduct(Number(key), signal).then((product) => product.nameUz);

/**
 * Tanlangan mahsulotlar nomlari: ro'yxatdan tanlanganlari darhol, «Chegirma berish» yoki tahrirlashdan
 * kelganlari — `GET /admin/products/:id` bilan (faqat ko'rinadigan chiplar uchun).
 */
function useProductNames(ids: readonly number[]) {
  const [known, setKnown] = useState<ReadonlyMap<number, string>>(new Map());
  const fetched = useLazyValues(ids.filter((id) => !known.has(id)).map(String), loadProductName, {
    parallel: PARALLEL,
  });
  return {
    label: (id: number) => {
      const name = known.get(id) ?? fetched.get(String(id));
      // `null` — server 404 qaytardi; vaqtinchalik xatoda nom qayta so'raladi (shu orada va urinishlar tugasa — «#15»)
      return name === undefined ? `#${id}` : name === null ? `#${id} (topilmadi)` : name;
    },
    remember: (items: ProductListItem[]) =>
      setKnown((previous) => {
        const next = new Map(previous);
        for (const item of items) next.set(item.id, item.nameUz);
        return next;
      }),
  };
}

/**
 * Form.Item beradigan xato/izoh id'lari — «qoʻshish» tugmasiga (xatoda fokus shu tugmaga keladi va ekran o'quvchi
 * xato matnini o'qiydi). `aria-invalid` tugmaga qo'yilmaydi (button roli uni qo'llamaydi).
 */
interface FieldAria {
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
}

interface ProductSelectionProps extends FieldAria {
  id?: string;
  value?: number[];
  onChange?(value: number[]): void;
}

/**
 * Tanlangan mahsulotlar: chiplar, «Mahsulot qoʻshish», ko'p bo'lsa «yana N ta» (bosilsa — yana ko'rsatiladi)
 * va «Hammasini olib tashlash». Tanlash oynasida belgini olib, tanlanganini ham olib tashlash mumkin.
 */
export function ProductSelection({ id, value = [], onChange, ...aria }: ProductSelectionProps) {
  const [open, setOpen] = useState(false);
  // Har ochilishda oyna toza holatdan (qidiruv, belgilanganlar) — yangi `key`
  const [session, setSession] = useState(0);
  const [limit, setLimit] = useState(MAX_CHIPS);
  const shown = value.slice(0, limit);
  const names = useProductNames(shown);
  const hidden = value.length - shown.length;
  const focus = useChipFocus();
  return (
    <div className="adm-promo-chips" ref={focus.list}>
      <span className="sr-only" aria-live="polite">
        {value.length ? `Tanlangan: ${formatNumber(value.length)} ta mahsulot` : 'Mahsulot tanlanmagan'}
      </span>
      {shown.map((productId, index) => (
        <Chip
          key={productId}
          id={productId}
          label={names.label(productId)}
          onRemove={() => {
            onChange?.(value.filter((item) => item !== productId));
            focus.focusLater(neighbour(shown, index));
          }}
        />
      ))}
      {hidden > 0 ? (
        <Button
          type="link"
          size="small"
          className="adm-promo-chips__more"
          aria-label={`Yana ${formatNumber(Math.min(hidden, MORE_CHIPS))} tasini koʻrsatish (jami yana ${formatNumber(hidden)} ta)`}
          onClick={() => {
            // Fokus — birinchi yangi chipga (tugma hammasi ko'ringach yo'qoladi)
            focus.focusLater(value[shown.length]);
            setLimit((current) => current + MORE_CHIPS);
          }}
        >
          yana {formatNumber(hidden)} ta
        </Button>
      ) : null}
      <button
        id={id}
        ref={focus.add}
        type="button"
        className="adm-promo-add"
        aria-describedby={aria['aria-describedby']}
        onClick={() => {
          setSession((value) => value + 1);
          setOpen(true);
        }}
      >
        <PlusIcon size={14} />
        Mahsulot qoʻshish
      </button>
      {value.length > 1 ? (
        <Button
          type="link"
          size="small"
          className="adm-promo-chips__clear"
          onClick={() => {
            onChange?.([]);
            focus.focusLater(undefined);
          }}
        >
          Hammasini olib tashlash
        </Button>
      ) : null}
      <ProductPicker
        key={session}
        open={open}
        selected={value}
        onClose={() => setOpen(false)}
        onApply={(added, removed) => {
          names.remember(added);
          const drop = new Set(removed);
          const kept = value.filter((item) => !drop.has(item));
          const known = new Set(kept);
          onChange?.([...kept, ...added.map((item) => item.id).filter((item) => !known.has(item))]);
        }}
      />
    </div>
  );
}

interface CategorySelectionProps extends FieldAria {
  id?: string;
  value?: number[];
  onChange?(value: number[]): void;
  catalog: CategoryCatalog;
}

/** Tanlangan kategoriyalar: chiplar va «Kategoriya qoʻshish» (ota kategoriya — ichidagilari bilan) */
export function CategorySelection({ id, value = [], onChange, catalog, ...aria }: CategorySelectionProps) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const label = (categoryId: number) => catalog.byId.get(categoryId)?.label ?? `#${categoryId}`;
  const focus = useChipFocus();
  return (
    <div className="adm-promo-chips" ref={focus.list}>
      <span className="sr-only" aria-live="polite">
        {value.length ? `Tanlangan: ${formatNumber(value.length)} ta kategoriya` : 'Kategoriya tanlanmagan'}
      </span>
      {value.map((categoryId, index) => (
        <Chip
          key={categoryId}
          id={categoryId}
          label={label(categoryId)}
          onRemove={() => {
            onChange?.(value.filter((item) => item !== categoryId));
            focus.focusLater(neighbour(value, index));
          }}
        />
      ))}
      <button
        id={id}
        ref={focus.add}
        type="button"
        className="adm-promo-add"
        aria-describedby={aria['aria-describedby']}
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
