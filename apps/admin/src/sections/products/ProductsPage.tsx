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
  // Fokusdagi tugma yo'qolsa (tanlov paneli yopildi, qator ro'yxatdan chiqdi, «Tozalash» o'zi yashirindi) — ro'yxatga
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const mobileListRef = useRef<HTMLDivElement>(null);
  // Sahifa sakramasin (masalan, pastdagi oxirgi «Yana yuklash» yo'qolganda ro'yxat boshiga)
  const focusList = useCallback(
    () => (mobile ? mobileListRef : panelRef).current?.focus({ preventScroll: true }),
    [mobile],
  );
  // Tanlov (kompyuter): sahifalar orasida saqlanadi, filtr o'zgarsa tozalanadi
  const [selection, setSelection] = useState({ key: '', items: NO_SELECTION });
  /** Amal javobi kech keladi (oyna ochilgan paytdagi render yopilmasi eskirgan) — eng so'nggi tanlov va ro'yxat */
  const latest = useRef({ selection, key: list.key });
  useEffect(() => {
    latest.current = { selection, key: list.key };
  });
  const { reload } = list;
  const onActionsChanged = useCallback(
    (uncertain?: readonly ActionTarget[]) => {
      reload();
      // Natija noma'lum (tarmoq/vaqt/5xx): server so'rovdagi mahsulotlarning bir qismini o'zgartirgan yoki o'chirgan
      // bo'lishi mumkin — tanlovda «arvoh» qolmasin (soni tasdiq matniga kirib, qayta amalda «Mahsulot topilmadi»
      // bo'lardi). Tanlovdan aynan so'rovdagilar olinadi: so'rovga kirmagan tanlanganlarga (boshqa sahifalar, «⋯»
      // qator amalida qolgan qatorlar) amal tegmagan. Ro'yxat bilan solishtirilmaydi — u faqat joriy sahifa, sahifalar
      // siljigan bo'lishi ham mumkin. Qaysi biri o'zgargani noma'lum — xabar shuni aytadi.
      if (!uncertain?.length) return;
      const { selection: current, key } = latest.current;
      const affected = uncertain.filter((target) => current.items.has(target.id));
      if (!affected.length) return;
      const gone = new Set(affected.map((target) => target.id));
      setSelection({ key: current.key, items: new Map([...current.items].filter(([id]) => !gone.has(id))) });
      // Boshqa filtrdagi (ko'rinmayotgan) tanlov jimgina tozalanadi
      if (current.key !== key) return;
      const [single] = affected;
      const what =
        affected.length === 1 && single ? `«${single.nameUz}»` : `${formatNumber(affected.length)} ta mahsulot`;
      void message.info(
        `Amal natijasi nomaʼlum — ${what} tanlovdan olindi. Roʻyxatni tekshirib, keragini qayta tanlang.`,
        6,
      );
    },
    [reload, message],
  );
  const actions = useProductActions(onActionsChanged, focusList);
  const categories = useCategoryOptions();
  const { search } = useLocation();
  const listId = useId();

  useEffect(() => rememberListSearch(search), [search]);

  // Sahifadagi (portallardan tashqari) oxirgi fokuslangan element
  const lastFocused = useRef<Element | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const remember = (event: FocusEvent) => {
      lastFocused.current = event.target instanceof Element ? event.target : null;
    };
    // Foydalanuvchi o'zi bo'sh joyni bosdi (element joyida) — keyin u o'chirilsa fokus tortib olinmasin
    const forget = (event: FocusEvent) => {
      const target = event.target;
      if (event.relatedTarget !== null || !(target instanceof Element)) return;
      queueMicrotask(() => {
        if (target.isConnected && lastFocused.current === target) lastFocused.current = null;
      });
    };
    root.addEventListener('focusin', remember);
    root.addEventListener('focusout', forget);
    return () => {
      root.removeEventListener('focusin', remember);
      root.removeEventListener('focusout', forget);
    };
  }, []);
  // Har yangilanishdan keyin: fokusdagi tugma DOM'dan chiqib, fokus <body> ga tushgan bo'lsa — ro'yxatga
  useEffect(() => {
    const last = lastFocused.current;
    if (!last || last.isConnected) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    lastFocused.current = null;
    focusList();
  });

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
  /** Hozir ochiq varaqdagi mahsulot (kech kelgan saqlash javobi keyingi mahsulot varag'ini yopmasin) */
  const editingId = useRef<number | null>(null);
  const openEdit = (item: ProductListItem) => {
    editingId.current = item.id;
    setEditing(item);
    setEditOpen(true);
  };
  const closeEdit = () => {
    editingId.current = null;
    setEditOpen(false);
  };
  const [filtersOpen, setFiltersOpen] = useState(false);
  const showFiltered = useRef<HTMLButtonElement>(null);
  const onSaved = (product: ProductDetails, keepOpen: boolean) => {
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
    // Tab sonlari va holat filtri yangilansin
    list.reload();
    const current = editingId.current === product.id;
    // Ogohlantirish varaqda ko'rinib turibdi
    if (keepOpen && current) return;
    if (current) closeEdit();
    const warnings = product.warnings ?? [];
    if (warnings.length) {
      void message.warning(
        `«${product.nameUz}» saqlandi. Diqqat: ${warnings.map((warning) => warning.message).join('; ')}`,
        6,
      );
    } else {
      void message.success(`«${product.nameUz}» saqlandi`);
    }
  };

  const filtered = hasFilters(state);
  /** Yangi filtr yuklanmadi (xato) — eski ro'yxat xira, eski sonlar ko'rsatilmaydi */
  const stale = data !== null && !fresh && !list.loading;
  const description =
    data && !stale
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
    <div ref={rootRef} className={mobile ? 'adm-pl adm-pl--mobile' : 'adm-pl'}>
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
          ref={mobileListRef}
          id={listId}
          items={items}
          total={total}
          initialLoading={!data && list.loading}
          refreshing={list.loading && !fresh}
          stale={stale}
          loadingMore={list.loading && fresh && state.page > data.page}
          moreFailed={moreFailed}
          // Sahifa soni bo'yicha (takror qatorlar tashlanib `items` kam qolsa ham bo'sh sahifalar so'ralmaydi)
          hasMore={fresh && data.page < data.lastPage}
          onMore={() => {
            if (!data) return;
            // URL'dagi sahifalar hali yuklanmagan (xato yoki qaytgandagi 10 dan keyingilari) — faqat yetishmaganlari
            if (state.page > data.page) list.retry();
            else update({ page: data.page + 1 }, { replace: true, keepScroll: true });
          }}
          onOpen={openEdit}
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
          className={stale ? 'adm-pl-panel adm-pl-panel--stale' : 'adm-pl-panel'}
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
          <QuickEditSheet
            item={editing}
            open={editOpen}
            onClose={closeEdit}
            onSaved={onSaved}
            onClosed={() => {
              // Varaq fokusni ochgan kartochkaga qaytaradi; u ro'yxatdan chiqqan bo'lsa (holati o'zgardi) — ro'yxatga
              const active = document.activeElement;
              if (!active || active === document.body) focusList();
            }}
          />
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
                <Button
                  onClick={() => {
                    resetFilters();
                    // Tugma o'chadi — fokus yo'qolmasin
                    showFiltered.current?.focus();
                  }}
                  disabled={!extra && !state.q}
                >
                  Tozalash
                </Button>
                <Button ref={showFiltered} type="primary" onClick={() => setFiltersOpen(false)}>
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
