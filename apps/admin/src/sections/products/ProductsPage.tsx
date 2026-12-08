import { Alert, App, Button, Drawer, Empty, Result } from 'antd';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { errorMessage } from '@/api/client';
import type { BulkResult, ProductDetails, ProductListItem } from '@/api/products';
import { CountBadge } from '@/components/CountBadge';
import { PageHeader } from '@/components/PageHeader';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { BulkBar, ExportButton, MoveToCategoryModal, useProductActions, type ActionTarget } from './actions';
import { FilterControls, LinkButton, SearchBox, StatusChips, StatusTabs, useCategoryOptions } from './controls';
import { formatNumber, productsCount } from './format';
import { FilterIcon, PlusIcon } from './icons';
import {
  DEFAULT_SORT,
  extraFilterCount,
  hasFilters,
  parseListState,
  rememberListSearch,
  toApiFilter,
  toSearchParams,
  type ListState,
} from './list-query';
import { MobileProductList } from './MobileProductList';
import { ProductsTable } from './ProductsTable';
import { QuickEditSheet } from './QuickEditSheet';
import { useProductList } from './useProductList';
import './products.css';

const NEW_PRODUCT_PATH = '/products/new';
const NO_SELECTION = new Map<number, ActionTarget>();

interface UpdateOptions {
  /** Tarixga yangi yozuv qo'shmasin (qidiruv yozilayotganda, «Yana yuklash») */
  replace?: boolean;
  /** Sahifa tepaga qaytmasin («Yana yuklash») */
  keepScroll?: boolean;
}

function EmptyState({ state, onReset }: { state: ListState; onReset(): void }) {
  if (hasFilters(state)) {
    const q = state.q.trim();
    return (
      <Empty
        className="adm-pl-empty"
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <>
            <strong className="adm-pl-empty__title">Hech narsa topilmadi</strong>
            <span>
              {q
                ? `«${q}» boʻyicha mahsulot yoʻq. Nomini yoki artikulini tekshiring yoki filtrlarni tozalang.`
                : 'Tanlangan filtrlarga mos mahsulot yoʻq.'}
            </span>
          </>
        }
      >
        <Button onClick={onReset}>Filtrlarni tozalash</Button>
      </Empty>
    );
  }
  if (state.status) {
    return (
      <Empty
        className="adm-pl-empty"
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={<strong className="adm-pl-empty__title">Bu holatda mahsulot yoʻq</strong>}
      />
    );
  }
  return (
    <Empty
      className="adm-pl-empty"
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={<strong className="adm-pl-empty__title">Hali mahsulot yoʻq</strong>}
    >
      <LinkButton to={NEW_PRODUCT_PATH} type="primary" icon={<PlusIcon />}>
        Mahsulot qoʻshish
      </LinkButton>
    </Empty>
  );
}

/**
 * Mahsulotlar ro'yxati (ADM-04; maket: AdminProducts, AdminMobileProducts).
 * Filtr, saralash va sahifa URL'da — tahrirlab qaytganda tiklanadi (TC7).
 */
export default function ProductsPage() {
  const { message } = App.useApp();
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => parseListState(params), [params]);
  const mobile = useIsMobile();
  const list = useProductList(state, mobile);
  // Amaldan keyin fokus qaytadigan tugma yo'qolsa (tanlov paneli yopildi, qator ro'yxatdan chiqdi) — ro'yxatga
  const panelRef = useRef<HTMLDivElement>(null);
  const actions = useProductActions(list.reload, () => panelRef.current?.focus());
  const categories = useCategoryOptions();
  const { search } = useLocation();
  const listId = useId();

  useEffect(() => rememberListSearch(search), [search]);

  const update = useCallback(
    (patch: Partial<ListState>, options: UpdateOptions = {}) => {
      setParams(
        (previous) => {
          const next = { ...parseListState(previous), ...patch };
          // Filtr o'zgarsa — birinchi sahifa
          if (!('page' in patch)) next.page = 1;
          return toSearchParams(next);
        },
        { replace: options.replace, preventScrollReset: options.keepScroll },
      );
    },
    [setParams],
  );
  const resetFilters = () =>
    update({ q: '', categoryId: undefined, stock: undefined, onSale: false, sort: DEFAULT_SORT });

  const data = list.data;
  const fresh = data !== null && data.key === list.key;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const counts = data?.statusCounts;

  // Oxirgi sahifadagi hammasi yashirilsa/o'chirilsa yoki URL'da ortiqcha sahifa — mavjud oxirgisiga
  useEffect(() => {
    if (mobile || !fresh || list.loading || items.length || !total || state.page <= 1) return;
    update({ page: Math.max(1, Math.ceil(total / state.pageSize)) }, { replace: true });
  }, [mobile, fresh, list.loading, items.length, total, state.page, state.pageSize, update]);

  // Tanlov (kompyuter): sahifalar orasida saqlanadi, filtr o'zgarsa tozalanadi
  const [selection, setSelection] = useState({ key: '', items: NO_SELECTION });
  const selected = selection.key === list.key ? selection.items : NO_SELECTION;
  const selectedList = [...selected.values()];
  const onSelect = (ids: number[], rows: ProductListItem[]) => {
    const next = new Map<number, ActionTarget>();
    for (const id of ids) {
      const target = selected.get(id) ?? rows.find((row) => row.id === id) ?? items.find((row) => row.id === id);
      if (target) next.set(id, target);
    }
    setSelection({ key: list.key, items: next });
  };
  const afterBulk = (result: BulkResult) => {
    if (!selected.size) return;
    const done = new Set(result.succeeded);
    setSelection({ key: list.key, items: new Map([...selected].filter(([id]) => !done.has(id))) });
  };
  const [moving, setMoving] = useState(false);

  // Telefon: «Tez tahrirlash» va filtr paneli
  const [editing, setEditing] = useState<ProductListItem | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const onSaved = (product: ProductDetails) => {
    list.patchItem(product.id, {
      price: product.price,
      salePrice: product.salePrice,
      effectivePrice: product.effectivePrice,
      discountPercent: product.discountPercent,
      stock: product.stock,
      availability: product.availability,
      status: product.status,
      statusLabel: product.statusLabel,
      version: product.version,
    });
    setEditOpen(false);
    void message.success(`«${product.nameUz}» saqlandi`);
    // Tab sonlari va holat filtri yangilansin
    list.reload();
  };

  const filtered = hasFilters(state);
  const description = data
    ? filtered
      ? `${formatNumber(total)} ta topildi`
      : mobile
        ? `${formatNumber(counts?.all ?? total)} ta`
        : productsCount(counts?.all ?? total)
    : null;

  // Qidiruv/filtr/tab natijasi ekran o'quvchiga aytiladi (yozish joyidan chiqmasdan)
  const announcement =
    fresh && !list.loading && (filtered || state.status)
      ? total
        ? `Roʻyxatda ${formatNumber(total)} ta mahsulot`
        : 'Roʻyxat boʻsh: mos mahsulot yoʻq'
      : '';

  const empty = <EmptyState state={state} onReset={resetFilters} />;
  /** Telefon: «Yana yuklash» xato bilan tugadi (xabar tugma yonida, tugma qayta so'raydi) */
  const moreFailed = mobile && fresh && Boolean(list.error) && !list.loading && state.page > data.page;
  const loadError =
    list.error && !list.loading ? (
      data ? (
        <Alert
          type="error"
          showIcon
          className="adm-pl-alert"
          title={errorMessage(list.error)}
          action={
            <Button size="small" onClick={list.reload}>
              Qayta urinish
            </Button>
          }
        />
      ) : (
        <Result
          status="warning"
          title={<h2 className="adm-result-title">Mahsulotlarni yuklab boʻlmadi</h2>}
          subTitle={errorMessage(list.error)}
          extra={
            <Button type="primary" onClick={list.reload}>
              Qayta urinish
            </Button>
          }
        />
      )
    ) : null;

  const statusProps = {
    value: state.status,
    counts,
    onChange: (status: ListState['status']) => update({ status }),
    controls: listId,
  };
  const search_ = (
    <SearchBox
      value={state.q}
      onSearch={(q) => update({ q }, { replace: true })}
      placeholder={mobile ? 'Nomi yoki artikul (NF-1042)' : 'Nom yoki artikul boʻyicha qidirish'}
      label={mobile ? 'Mahsulot qidirish' : 'Nom yoki artikul boʻyicha qidirish'}
      mobile={mobile}
    />
  );
  const extra = extraFilterCount(state);

  return (
    <div className={mobile ? 'adm-pl adm-pl--mobile' : 'adm-pl'}>
      <PageHeader
        title="Mahsulotlar"
        description={description}
        actions={
          mobile ? (
            <LinkButton
              to={NEW_PRODUCT_PATH}
              type="primary"
              className="adm-pl-add"
              aria-label="Mahsulot qoʻshish"
              icon={<PlusIcon size={20} />}
            />
          ) : (
            <>
              <ExportButton filter={toApiFilter(state)} total={fresh ? total : undefined} />
              <LinkButton to={NEW_PRODUCT_PATH} type="primary" icon={<PlusIcon />}>
                Mahsulot qoʻshish
              </LinkButton>
            </>
          )
        }
      />

      {mobile ? (
        <div className="adm-pl-mtop">
          <div className="adm-pl-msearch">
            {search_}
            <Button
              className="adm-pl-filter-btn"
              aria-label={extra ? `Filtr va saralash, ${extra} ta tanlangan` : 'Filtr va saralash'}
              aria-haspopup="dialog"
              onClick={() => setFiltersOpen(true)}
              icon={<FilterIcon size={20} />}
            >
              <CountBadge count={extra} label={(n) => `${n} ta filtr`} className="adm-pl-filter-count" />
            </Button>
          </div>
          <StatusChips {...statusProps} />
        </div>
      ) : (
        <>
          <StatusTabs {...statusProps} />
          <div className="adm-pl-filters">
            {search_}
            <FilterControls state={state} categories={categories} onChange={(patch) => update(patch)} />
            {filtered || state.sort !== DEFAULT_SORT ? (
              <Button type="link" className="adm-pl-reset" onClick={resetFilters}>
                Tozalash
              </Button>
            ) : null}
          </div>
        </>
      )}

      <div role="status" className="sr-only">
        {announcement}
      </div>

      {data && !moreFailed ? loadError : null}

      {!mobile && selected.size ? (
        <BulkBar
          selected={selectedList}
          actions={actions}
          onMove={() => setMoving(true)}
          onClear={() => setSelection({ key: list.key, items: NO_SELECTION })}
          onDone={afterBulk}
        />
      ) : null}

      {!data && loadError ? (
        loadError
      ) : mobile ? (
        <MobileProductList
          id={listId}
          items={items}
          total={total}
          initialLoading={!data && list.loading}
          refreshing={list.loading && !fresh}
          loadingMore={list.loading && fresh && state.page > data.page}
          moreFailed={moreFailed}
          hasMore={fresh && items.length < total}
          onMore={() => {
            if (!data) return;
            // Keyingi sahifa yuklanmagan bo'lsa URL'da u allaqachon bor — qayta so'raymiz
            if (moreFailed) list.reload();
            else update({ page: data.page + 1 }, { replace: true, keepScroll: true });
          }}
          onOpen={(item) => {
            setEditing(item);
            setEditOpen(true);
          }}
          empty={empty}
        />
      ) : (
        <div
          ref={panelRef}
          id={listId}
          role="tabpanel"
          aria-label="Mahsulotlar roʻyxati"
          aria-busy={list.loading}
          tabIndex={-1}
          className="adm-pl-panel"
        >
          <ProductsTable
            state={state}
            items={items}
            total={total}
            loading={list.loading}
            selectedIds={[...selected.keys()]}
            onSelect={onSelect}
            onChange={(patch) => update(patch)}
            actions={actions}
            onRowAction={afterBulk}
            empty={empty}
          />
        </div>
      )}

      <MoveToCategoryModal
        open={moving}
        targets={selectedList}
        categories={categories}
        actions={actions}
        onClose={() => setMoving(false)}
        onDone={afterBulk}
      />

      {mobile ? (
        <>
          <QuickEditSheet item={editing} open={editOpen} onClose={() => setEditOpen(false)} onSaved={onSaved} />
          <Drawer
            open={filtersOpen}
            placement="bottom"
            size="auto"
            title="Filtr va saralash"
            onClose={() => setFiltersOpen(false)}
            rootClassName="adm-pl-sheet adm-pl-filters-sheet"
            closable={{ placement: 'end', 'aria-label': 'Yopish' }}
          >
            <div className="adm-pl-msheet">
              <FilterControls state={state} categories={categories} onChange={(patch) => update(patch)} stacked />
              <div className="adm-pl-msheet__actions">
                <Button onClick={resetFilters} disabled={!extra && !state.q}>
                  Tozalash
                </Button>
                <Button type="primary" onClick={() => setFiltersOpen(false)}>
                  {data && fresh ? `${formatNumber(total)} ta mahsulotni koʻrsatish` : 'Koʻrsatish'}
                </Button>
              </div>
            </div>
          </Drawer>
        </>
      ) : null}
    </div>
  );
}
