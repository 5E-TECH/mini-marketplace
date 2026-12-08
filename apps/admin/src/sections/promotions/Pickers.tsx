import { Button, Checkbox, Empty, Input, Modal, Spin } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage, isAbortError } from '@/api/client';
import { fetchProducts, type ProductListItem } from '@/api/products';
import { PROMOTION_LIMITS } from '@/api/promotions';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { formatMoney, formatNumber } from './format';
import { ImageIcon, SearchIcon } from './icons';
import type { CategoryCatalog } from './parts';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

const STATUS_NOTE: Record<ProductListItem['status'], string | null> = {
  PUBLISHED: null,
  DRAFT: 'Qoralama — saytda yoʻq',
  HIDDEN: 'Yashirilgan — saytda yoʻq',
};

interface ProductPickerProps {
  open: boolean;
  /** Formada allaqachon tanlanganlar */
  selected: readonly number[];
  onClose(): void;
  /** Yangi belgilanganlar va belgisi olingan (formadan olib tashlanadigan) tanlanganlar */
  onApply(added: ProductListItem[], removed: number[]): void;
}

interface ResultState {
  /** `query|page|attempt` — qaysi so'rovning javobi */
  key: string;
  query: string;
  items: ProductListItem[];
  total: number;
  error: unknown;
}

/**
 * «Mahsulot qoʻshish»: nom yoki artikul bo'yicha qidirib, bir nechtasini belgilash; tanlanganining belgisini olib —
 * formadan olib tashlash (ko'p mahsulotda chip ko'rinmaganlari ham qidiruv bilan topiladi).
 * Har ochilishda yangi `key` bilan chiziladi (ota komponent) — qidiruv va belgilar toza.
 */
export function ProductPicker({ open, selected, onClose, onApply }: ProductPickerProps) {
  const mobile = useIsMobile();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<ResultState | null>(null);
  const [checked, setChecked] = useState<ReadonlyMap<number, ProductListItem>>(new Map());
  const [unchecked, setUnchecked] = useState<ReadonlySet<number>>(new Set());
  const already = new Set(selected);
  const room = PROMOTION_LIMITS.products - already.size + unchecked.size - checked.size;
  const requestKey = `${query}|${page}|${attempt}`;

  useEffect(() => {
    const next = text.trim();
    if (next === query) return;
    const timer = window.setTimeout(() => {
      setQuery(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text, query]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetchProducts({ q: query || undefined, sort: 'name', page, pageSize: PAGE_SIZE }, controller.signal).then(
      (list) =>
        setResult((previous) => ({
          key: requestKey,
          query,
          items: page > 1 && previous?.query === query ? [...previous.items, ...list.items] : list.items,
          total: list.total,
          error: null,
        })),
      (reason: unknown) => {
        if (controller.signal.aborted || isAbortError(reason)) return;
        setResult((previous) => ({
          key: requestKey,
          query,
          items: previous?.query === query ? previous.items : [],
          total: previous?.query === query ? previous.total : 0,
          error: reason,
        }));
      },
    );
    return () => controller.abort();
  }, [open, query, page, requestKey]);

  const loading = open && result?.key !== requestKey;
  const error = result?.key === requestKey ? result.error : null;

  const toggle = (item: ProductListItem, on: boolean) => {
    if (already.has(item.id)) {
      setUnchecked((previous) => {
        const next = new Set(previous);
        if (on) next.delete(item.id);
        else next.add(item.id);
        return next;
      });
      return;
    }
    setChecked((previous) => {
      const next = new Map(previous);
      if (on) next.set(item.id, item);
      else next.delete(item.id);
      return next;
    });
  };
  const applyLabel = unchecked.size
    ? checked.size
      ? `Saqlash (+${formatNumber(checked.size)}, −${formatNumber(unchecked.size)})`
      : `Olib tashlash (${formatNumber(unchecked.size)})`
    : checked.size
      ? `Qoʻshish (${formatNumber(checked.size)})`
      : 'Qoʻshish';

  const items = result?.query === query ? result.items : [];
  const total = result?.query === query ? result.total : 0;

  return (
    <Modal
      open={open}
      title="Mahsulot qoʻshish"
      onCancel={onClose}
      width={mobile ? 'calc(100vw - 24px)' : 640}
      className="adm-promo-picker"
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={onClose}>
          Bekor qilish
        </Button>,
        <Button
          key="add"
          type="primary"
          disabled={!checked.size && !unchecked.size}
          onClick={() => {
            onApply([...checked.values()], [...unchecked]);
            onClose();
          }}
        >
          {applyLabel}
        </Button>,
      ]}
    >
      <Input
        type="search"
        className="adm-promo-picker__search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        prefix={<SearchIcon size={16} />}
        placeholder="Nomi yoki artikuli"
        aria-label="Mahsulot qidirish"
        allowClear
        autoComplete="off"
        enterKeyHint="search"
        maxLength={100}
      />
      <div className="adm-promo-picker__list" aria-busy={loading}>
        {error && !items.length ? (
          <div className="adm-promo-picker__state" role="alert">
            {errorMessage(error)}{' '}
            <Button type="link" onClick={() => setAttempt((value) => value + 1)}>
              Qayta urinish
            </Button>
          </div>
        ) : !loading && !items.length ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={query ? `«${query}» boʻyicha mahsulot topilmadi` : 'Mahsulot yoʻq'}
          />
        ) : (
          <ul className="adm-promo-picker__items">
            {items.map((item) => {
              const isSelected = already.has(item.id);
              const isChecked = isSelected ? !unchecked.has(item.id) : checked.has(item.id);
              const note = STATUS_NOTE[item.status];
              return (
                <li key={item.id}>
                  <Checkbox
                    className="adm-promo-picker__item"
                    checked={isChecked}
                    disabled={!isChecked && room <= 0}
                    onChange={(event) => toggle(item, event.target.checked)}
                  >
                    <span className="adm-promo-picker__thumb" aria-hidden="true">
                      {item.image ? <img src={item.image.thumbnailUrl ?? item.image.url} alt="" /> : <ImageIcon />}
                    </span>
                    <span className="adm-promo-picker__text">
                      <span className="adm-promo-picker__name">{item.nameUz}</span>
                      <span className="adm-promo-picker__meta">
                        {item.sku} · {formatMoney(item.price)}
                        {isSelected ? (isChecked ? ' · tanlangan' : ' · olib tashlanadi') : ''}
                      </span>
                      {note ? <span className="adm-promo-picker__note">{note}</span> : null}
                    </span>
                  </Checkbox>
                </li>
              );
            })}
          </ul>
        )}
        {loading ? (
          <div className="adm-promo-picker__state">
            <Spin size="small" /> Yuklanmoqda…
          </div>
        ) : null}
        {error && items.length ? (
          // Keyingi sahifa kelmadi: o'sha sahifa qayta so'raladi (keyingisiga o'tib ketilmaydi)
          <div className="adm-promo-picker__state" role="alert">
            {errorMessage(error)}{' '}
            <Button type="link" onClick={() => setAttempt((value) => value + 1)}>
              Qayta urinish
            </Button>
          </div>
        ) : null}
        {!loading && !error && items.length < total ? (
          <Button block onClick={() => setPage((value) => value + 1)}>
            Yana yuklash ({formatNumber(total - items.length)})
          </Button>
        ) : null}
      </div>
      {room <= 0 ? (
        <p className="adm-promo-picker__limit" role="status">
          Bitta aksiyada koʻpi bilan {formatNumber(PROMOTION_LIMITS.products)} ta mahsulot boʻladi
        </p>
      ) : null}
    </Modal>
  );
}

interface CategoryPickerProps {
  open: boolean;
  value: readonly number[];
  catalog: CategoryCatalog;
  onClose(): void;
  onSave(ids: number[]): void;
}

/**
 * Kategoriyalarni tanlash (har ochilishda yangi `key` bilan). Ota kategoriya tanlansa, uning ichidagilari ham kiradi (API qoidasi) — ular alohida
 * belgilanmaydi.
 */
export function CategoryPicker({ open, value, catalog, onClose, onSave }: CategoryPickerProps) {
  const mobile = useIsMobile();
  // Har ochilishda yangi `key` bilan chiziladi — formadagi qiymatdan boshlanadi
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set(value));

  const toggle = (id: number, on: boolean) =>
    setChecked((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const save = () => {
    // Ota kategoriya bilan birga kiradigan bolalari alohida saqlanmaydi
    const ids = [...checked].filter((id) => {
      const parent = catalog.byId.get(id)?.parentId;
      return parent === null || parent === undefined || !checked.has(parent);
    });
    onSave(ids.slice(0, PROMOTION_LIMITS.categories));
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Kategoriyalar"
      onCancel={onClose}
      width={mobile ? 'calc(100vw - 24px)' : 520}
      className="adm-promo-picker"
      footer={[
        <Button key="cancel" onClick={onClose}>
          Bekor qilish
        </Button>,
        <Button key="save" type="primary" onClick={save} disabled={catalog.status !== 'ready'}>
          Tanlash
        </Button>,
      ]}
    >
      <div className="adm-promo-picker__list">
        {catalog.status === 'loading' ? (
          <div className="adm-promo-picker__state">
            <Spin size="small" /> Yuklanmoqda…
          </div>
        ) : catalog.status === 'error' ? (
          <div className="adm-promo-picker__state" role="alert">
            Kategoriyalar yuklanmadi.{' '}
            <Button type="link" onClick={catalog.reload}>
              Qayta urinish
            </Button>
          </div>
        ) : !catalog.tree.length ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Kategoriya yoʻq" />
        ) : (
          <ul className="adm-promo-picker__items">
            {catalog.tree.map((parent) => {
              const parentOn = checked.has(parent.id);
              return (
                <li key={parent.id}>
                  <Checkbox
                    className="adm-promo-picker__item adm-promo-picker__item--category"
                    checked={parentOn}
                    onChange={(event) => toggle(parent.id, event.target.checked)}
                  >
                    <span className="adm-promo-picker__name">{parent.nameUz}</span>
                    <span className="adm-promo-picker__meta">{formatNumber(parent.productCount)} ta mahsulot</span>
                  </Checkbox>
                  {parent.children.length ? (
                    <ul className="adm-promo-picker__children">
                      {parent.children.map((child) => (
                        <li key={child.id}>
                          <Checkbox
                            className="adm-promo-picker__item adm-promo-picker__item--category"
                            checked={parentOn || checked.has(child.id)}
                            disabled={parentOn}
                            onChange={(event) => toggle(child.id, event.target.checked)}
                          >
                            <span className="adm-promo-picker__name">{child.nameUz}</span>
                            <span className="adm-promo-picker__meta">
                              {parentOn
                                ? `«${parent.nameUz}» bilan birga`
                                : `${formatNumber(child.productCount)} ta mahsulot`}
                            </span>
                          </Checkbox>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
