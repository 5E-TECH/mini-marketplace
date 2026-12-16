import { Alert, Button, Drawer, Empty, Result } from 'antd';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import type { NewOrdersDelivery } from '@/api/alerts';
import { errorMessage } from '@/api/client';
import type { OrderDetails } from '@/api/orders';
import { CountBadge } from '@/components/CountBadge';
import { PageHeader } from '@/components/PageHeader';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { ExportButton, FilterControls, SearchBox, StatusTabs } from './controls';
import { formatMoney, formatNumber, ordersCount } from './format';
import { FilterIcon, SearchIcon } from './icons';
import {
  extraFilterCount,
  filterKey,
  hasFilters,
  listPath,
  orderPath,
  parseListState,
  toApiFilter,
  toSearchParams,
  type ListState,
} from './list-query';
import { OrderPanel, type PanelDraft } from './OrderPanel';
import { OrdersList } from './OrdersList';
import { useOrderList, type ListData } from './useOrderList';
import { useTelegramDelivery } from './useTelegramDelivery';
import { useToday } from './useToday';
import './orders.css';

/** Yangi kelgan buyurtma ro'yxatda shuncha vaqt ajralib turadi */
const ARRIVED_HIGHLIGHT_MS = 8_000;

interface UpdateOptions {
  /** Tarixga yangi yozuv qo'shmasin (qidiruv yozilayotganda) */
  replace?: boolean;
}

/**
 * Sarlavha ostidagi izoh (maket: «Yangi buyurtma kelganda Telegram guruhga ham xabar boradi») — faqat haqiqatan
 * borayotgan bo'lsa. Holat nomaʼlum paytda bo'sh joy (sarlavha balandligi o'zgarmasin).
 */
const DELIVERY_NOTE: Readonly<Record<NewOrdersDelivery, string>> = {
  ON: 'Yangi buyurtma kelganda Telegram guruhga ham xabar boradi',
  FAILING: 'Telegram guruhga xabarlar hozir yetib bormayapti — yangi buyurtmalarni shu yerda kuzating',
  NOT_CONFIGURED: 'Telegram ulanmagan — yangi buyurtmalar faqat shu yerda koʻrinadi',
  OFF: 'Telegram guruhga yangi buyurtma xabari oʻchirilgan — buyurtmalar faqat shu yerda koʻrinadi',
};

/**
 * Telefonda tafsilot ochiq bo'lganda sahifa sarlavhasi (PageHeader) chizilmaydi — tab nomi baribir «Buyurtmalar»
 * (kompyuterdagidek, masalan «Buyurtma topilmadi» ekranida). Ochilgan buyurtma ustidan o'z nomini qo'yadi
 * (`useNestedDocumentTitle`): bu komponent undan oldin chiziladi, effekti ham oldin ishlaydi.
 */
function OrdersDocumentTitle() {
  useDocumentTitle('Buyurtmalar');
  return null;
}

/** `/orders/1048` → 1048; `/orders` → null; `/orders/abc` → 0 (topilmadi) */
function parseOrderId(value: string | undefined): number | null {
  if (value === undefined) return null;
  return /^\d{1,9}$/.test(value) && Number(value) > 0 ? Number(value) : 0;
}

interface LocationState {
  /** Tafsilot ro'yxatdan ochilgan: «Orqaga» — tarixda orqaga (ro'yxat o'sha joyida) */
  fromList?: boolean;
}

function EmptyState({ state, onReset }: { state: ListState; onReset(): void }) {
  if (hasFilters(state)) {
    const q = state.q.trim();
    return (
      <Empty
        className="adm-od-empty"
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <>
            <strong className="adm-od-empty__title">Hech narsa topilmadi</strong>
            <span>
              {q
                ? `«${q}» boʻyicha buyurtma yoʻq. Raqamni, ismni yoki telefonning oxirgi 4 raqamini tekshiring.`
                : 'Tanlangan filtrlarga mos buyurtma yoʻq.'}
            </span>
          </>
        }
      >
        <Button onClick={onReset}>Filtrlarni tozalash</Button>
      </Empty>
    );
  }
  return (
    <Empty
      className="adm-od-empty"
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        <strong className="adm-od-empty__title">
          {state.status ? 'Bu holatda buyurtma yoʻq' : 'Hali buyurtma yoʻq'}
        </strong>
      }
    />
  );
}

/**
 * Hozirgina kelgan buyurtmalar: oldingi ro'yxatda yo'q, undagi eng yangisidan keyin yaratilgan va hali «Yangi»
 * (boshqa menejer tasdiqlagani «Tasdiqlandi» tabiga tushsa — bu yangi buyurtma emas)
 */
function arrivedIds(previous: ListData, next: ListData): number[] {
  if (previous.key !== next.key || previous.page !== 1) return [];
  const known = new Set(previous.items.map((item) => item.id));
  const newest = previous.items.reduce((max, item) => Math.max(max, Date.parse(item.createdAt)), -Infinity);
  return next.items
    .filter((item) => item.status === 'NEW' && !known.has(item.id) && Date.parse(item.createdAt) > newest)
    .map((item) => item.id);
}

const PENDING_EMPTY = <span aria-hidden="true" />;
const NO_ARRIVALS = { ids: new Set<number>(), text: '' };

/**
 * Buyurtmalar (ADM-09; maket: AdminOrders, AdminMobile). Filtr, sahifa va ochiq buyurtma URL'da:
 * `/orders?status=NEW` — ro'yxat, `/orders/1048?status=NEW` — tafsilot (ro'yxat filtri saqlanadi).
 * Kompyuterda tafsilot o'ngdagi panelda, telefonda alohida ekranda (ro'yxat joyida qoladi — orqaga qaytganda
 * o'sha joyda).
 */
export default function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => parseListState(params), [params]);
  // Telefon: qidiruv maydoni ochiqligi — tafsilotdan qaytganda ham saqlanadi (sarlavha qayta chiziladi, ro'yxat surilmasin)
  const [mobileSearch, setMobileSearch] = useState(() => Boolean(state.q));
  const { id: idParam } = useParams();
  const orderId = parseOrderId(idParam);
  const mobile = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();
  const { search } = location;
  const fromList = Boolean((location.state as LocationState | null)?.fromList);
  const list = useOrderList(state);
  const listId = useId();
  const today = useToday();
  // Telefonda sarlavha izohi yo'q — so'ralmaydi
  const delivery = useTelegramDelivery(!mobile);

  const update = useCallback(
    (patch: Partial<ListState>, options: UpdateOptions = {}) => {
      setParams(
        (previous) => {
          const next = { ...parseListState(previous), ...patch };
          // Filtr o'zgarsa — birinchi sahifa
          if (!('page' in patch)) next.page = 1;
          return toSearchParams(next);
        },
        { replace: options.replace, preventScrollReset: true, state: location.state },
      );
    },
    [setParams, location.state],
  );
  const resetFilters = () => update({ q: '', from: undefined, to: undefined, source: undefined, utmSource: undefined });

  const data = list.data;
  const fresh = data !== null && data.key === list.key;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  // URL'dagi sahifa oxirgisidan katta (filtr torayib qoldi yoki qo'lda yozilgan) — mavjud oxirgisiga
  useEffect(() => {
    if (!fresh || list.loading || items.length || !total || state.page <= 1) return;
    update({ page: Math.max(1, Math.ceil(total / state.pageSize)) }, { replace: true });
  }, [fresh, list.loading, items.length, total, state.page, state.pageSize, update]);

  // Yangi kelgan buyurtmalar (avtomatik yangilanishda): bir necha soniya ajralib turadi va ekran o'quvchiga aytiladi
  const [arrived, setArrived] = useState<{ ids: ReadonlySet<number>; text: string }>(NO_ARRIVALS);
  const previousData = useRef<ListData | null>(null);
  useEffect(() => {
    const previous = previousData.current;
    previousData.current = data;
    if (!previous || !data || previous === data) return;
    const ids = arrivedIds(previous, data);
    if (!ids.length) return;
    // Raqamlar bilan — ketma-ket ikkita «1 ta yangi buyurtma» ham alohida aytiladi
    const numbers = data.items.filter((item) => ids.includes(item.id)).map((item) => `#${item.number}`);
    setArrived({
      ids: new Set(ids),
      text: `${formatNumber(ids.length)} ta yangi buyurtma keldi: ${numbers.join(', ')}`,
    });
  }, [data]);
  // Ajratish bir necha soniyadan keyin o'chadi (orada ro'yxat yana yangilansa ham)
  useEffect(() => {
    if (!arrived.ids.size) return;
    const timer = window.setTimeout(() => setArrived(NO_ARRIVALS), ARRIVED_HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [arrived]);

  // --- tafsilot ochish / yopish ------------------------------------------------------
  const panelRef = useRef<HTMLDivElement>(null);
  /** Ochiq buyurtmaning qoralamasi — 900 px chegarasidan o'tilganda (planshet burildi) panel qayta chiziladi */
  const draftRef = useRef<PanelDraft | null>(null);
  useEffect(() => {
    // Boshqa buyurtmaga o'tildi yoki panel yopildi — eski qoralama tiklanmaydi
    if (draftRef.current && draftRef.current.id !== orderId) draftRef.current = null;
  }, [orderId]);
  const drafts = useMemo(
    () => ({
      take: (id: number) => (draftRef.current?.id === id ? draftRef.current : null),
      keep: (draft: PanelDraft) => {
        draftRef.current = draft;
      },
    }),
    [],
  );

  const open = (id: number) => {
    if (id === orderId) return;
    // Kompyuterda: panel almashsa tarix to'lmasin; sahifa joyida qoladi
    navigate(orderPath(id, search), {
      replace: !mobile && orderId !== null,
      preventScrollReset: !mobile,
      state: { fromList: orderId === null ? true : fromList } satisfies LocationState,
    });
  };

  const close = () => {
    // Telefonda ro'yxatdan ochilgan bo'lsa — tarixda orqaga: ro'yxat o'sha joyida (ScrollRestoration)
    if (mobile && fromList) navigate(-1);
    else navigate(listPath(search), { replace: mobile, preventScrollReset: !mobile });
  };

  // Panel yopildi («×», «Orqaga» yoki tizimning orqaga ishorasi) — fokus aynan ochiq bo'lgan buyurtmaning qatoriga
  // (kartasiga), u ro'yxatda bo'lmasa — ro'yxatga
  const previousOrder = useRef(orderId);
  useLayoutEffect(() => {
    const was = previousOrder.current;
    previousOrder.current = orderId;
    if (was === null || orderId !== null) return;
    const target = document.querySelector<HTMLElement>(`[data-order-link="${was}"]`) ?? document.getElementById(listId);
    target?.focus({ preventScroll: true });
  }, [orderId, listId]);

  // Kompyuterda panel jadval ostiga tushgan bo'lsa (tor ekran) — ochilganda ko'rinsin
  useEffect(() => {
    if (mobile || !orderId) return;
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    if (rect.top > window.innerHeight * 0.75) panel.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [mobile, orderId]);

  const { patchItem, reload } = list;
  const onChanged = useCallback(
    (order: OrderDetails) => {
      patchItem(order.id, {
        status: order.status,
        statusLabel: order.statusLabel,
        version: order.version,
        total: order.total,
      });
      // Tab sonlari va holat filtri yangilansin
      reload(true);
    },
    [patchItem, reload],
  );

  // --- ko'rinish ---------------------------------------------------------------------
  const filtered = hasFilters(state);
  const stale = data !== null && !fresh && !list.loading;
  const counts = data && !stale ? data.statusCounts : undefined;
  // Son va summa sahifaga bog'liq emas: sahifa almashayotganda (filtr o'sha) eski qiymat qoladi, qator yo'qolib-chiqmaydi
  const summary: ListSummary | undefined =
    data && data.filterKey === filterKey(state)
      ? {
          total: data.total,
          totalSum: data.totalSum,
          revenue: data.revenue,
          // Holat tanlanmagan bo'lsa tab sonidagi «Bekor qilindi» — aynan shu filtrdagilar; tanlangan bo'lsa ular yo'q
          cancelled: state.status ? 0 : data.statusCounts.CANCELLED,
        }
      : undefined;
  const listVersion = orderId ? items.find((item) => item.id === orderId)?.version : undefined;

  const announcement =
    fresh && !list.loading && (filtered || state.status)
      ? total
        ? `Roʻyxatda ${ordersCount(total)}`
        : 'Roʻyxat boʻsh: mos buyurtma yoʻq'
      : '';

  const loadError =
    list.error && !list.loading ? (
      data ? (
        <Alert
          type="error"
          showIcon
          className="adm-od-alert"
          title={errorMessage(list.error)}
          action={
            <Button size="small" onClick={() => list.reload()}>
              Qayta urinish
            </Button>
          }
        />
      ) : (
        <Result
          status="warning"
          title={<h2 className="adm-result-title">Buyurtmalarni yuklab boʻlmadi</h2>}
          subTitle={errorMessage(list.error)}
          extra={
            <Button type="primary" onClick={() => list.reload()}>
              Qayta urinish
            </Button>
          }
        />
      )
    ) : null;

  const summaryLine = summary ? (
    <p className="adm-od-summary" aria-live="off">
      <SummaryText summary={summary} />
    </p>
  ) : null;

  const empty = <EmptyState state={state} onReset={resetFilters} />;
  const listView =
    !data && loadError ? (
      loadError
    ) : (
      <div
        id={listId}
        role="tabpanel"
        aria-label="Buyurtmalar roʻyxati"
        aria-busy={list.loading}
        tabIndex={-1}
        className={stale || (list.loading && !fresh) ? 'adm-od-list adm-od-list--stale' : 'adm-od-list'}
      >
        <OrdersList
          items={items}
          total={total}
          page={state.page}
          pageSize={state.pageSize}
          loading={list.loading && !data}
          selectedId={orderId}
          arrived={arrived.ids}
          search={search}
          today={today}
          onOpen={open}
          onPage={(page, pageSize) => {
            update(pageSize === state.pageSize ? { page } : { page: 1, pageSize }, { replace: false });
            // Sahifalash ro'yxat ostida — yangi sahifa boshidan ko'rinsin
            const top = document.getElementById(listId);
            if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView?.({ block: 'start' });
          }}
          // Birinchi yuklanish (yoki yangi filtr) tugamaguncha «Hech narsa topilmadi» chiqmasin. `null` emas: telefon
          // kartalari `null` da antd'ning umumiy «Maʼlumot yoʻq» rasmini chiqaradi
          empty={list.loading && !fresh ? PENDING_EMPTY : empty}
        />
      </div>
    );

  const statusTabs = (
    <StatusTabs
      value={state.status}
      counts={counts}
      onChange={(status) => update({ status })}
      controls={listId}
      mobile={mobile}
    />
  );

  const live = (
    <>
      <div role="status" className="sr-only">
        {announcement}
      </div>
      <div role="status" className="sr-only">
        {arrived.text}
      </div>
    </>
  );

  if (mobile) {
    const detail = orderId !== null;
    return (
      <div className="adm-od adm-od--mobile">
        <OrdersDocumentTitle />
        {detail ? (
          <OrderPanel
            key={orderId}
            id={orderId}
            mobile
            listVersion={listVersion}
            search={search}
            today={today}
            onClose={close}
            onChanged={onChanged}
            drafts={drafts}
          />
        ) : null}
        {/* Tafsilot ochiq — ro'yxat yashirin, lekin joyida (orqaga qaytganda o'sha joy) */}
        <div className="adm-od-mlist" hidden={detail}>
          {detail ? null : (
            <MobileListHeader
              state={state}
              today={today}
              filtersSummary={summary}
              searchOpen={mobileSearch}
              onSearchOpen={setMobileSearch}
              onUpdate={update}
              onReset={resetFilters}
            />
          )}
          {statusTabs}
          {live}
          {data ? loadError : null}
          {listView}
        </div>
      </div>
    );
  }

  return (
    <div className="adm-od">
      <PageHeader
        title="Buyurtmalar"
        description={delivery ? DELIVERY_NOTE[delivery] : '\u00a0'}
        actions={
          <>
            <SearchBox value={state.q} onSearch={(q) => update({ q }, { replace: true })} mobile={false} />
            <ExportButton filter={toApiFilter(state)} summary={summary} onStale={() => reload(true)} />
          </>
        }
      />
      {statusTabs}
      <div className="adm-od-filters">
        <FilterControls state={state} today={today} onChange={(patch) => update(patch)} />
        {filtered ? (
          <Button type="link" className="adm-od-reset" onClick={resetFilters}>
            Tozalash
          </Button>
        ) : null}
        {summaryLine}
      </div>
      {live}
      {data ? loadError : null}
      <div className="adm-od-layout">
        <section className="adm-od-main" aria-label="Roʻyxat">
          {listView}
        </section>
        <div ref={panelRef} className="adm-od-side">
          {orderId !== null ? (
            <OrderPanel
              id={orderId}
              mobile={false}
              listVersion={listVersion}
              search={search}
              today={today}
              onClose={close}
              onChanged={onChanged}
              drafts={drafts}
            />
          ) : (
            <aside className="adm-od-panel adm-od-panel--placeholder" aria-label="Buyurtma tafsilotlari">
              <p className="adm-od-placeholder__title">Buyurtmani tanlang</p>
              <p className="adm-muted">
                Roʻyxatdagi buyurtma bosilsa, mijoz, mahsulotlar va reklama manbasi shu yerda ochiladi.
              </p>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

/** Ro'yxat tepasidagi son va summalar */
interface ListSummary {
  total: number;
  /** Filtrdagi hamma buyurtmalar summasi (bekor qilinganlar ham) — Excel'dagi «Jami» bilan bir xil */
  totalSum: number;
  /** Tushum: bekor qilinganlarsiz — dashboard'dagi «tushum» bilan bir xil */
  revenue: number;
  /** Shu filtrdagi bekor qilinganlar */
  cancelled: number;
}

/**
 * «25 ta buyurtma · 16 711 000 soʻm» — Excel bilan bir xil. Bekor qilinganlar bo'lsa yonida tushum ham: dashboard
 * kartasidan («7 kunlik tushum») kelinganda o'sha raqam ko'rinadi va farq nimadan ekani aytiladi (ADM-03 Q).
 */
function SummaryText({ summary }: { summary: ListSummary }) {
  return (
    <>
      {ordersCount(summary.total)} · <span className="adm-od-summary__sum">{formatMoney(summary.totalSum)}</span>
      {summary.cancelled > 0 ? (
        <>
          {' '}
          · {formatNumber(summary.cancelled)} ta bekor · tushum{' '}
          <span className="adm-od-summary__sum">{formatMoney(summary.revenue)}</span>
        </>
      ) : null}
    </>
  );
}

interface MobileListHeaderProps {
  state: ListState;
  today: string;
  filtersSummary: ListSummary | undefined;
  searchOpen: boolean;
  onSearchOpen(open: boolean): void;
  onUpdate(patch: Partial<ListState>, options?: UpdateOptions): void;
  onReset(): void;
}

/** Telefon: sarlavha, qidiruv tugmasi (bosilsa maydon ochiladi), filtr varag'i (maket: AdminMobile) */
function MobileListHeader(props: MobileListHeaderProps) {
  const { state, today, filtersSummary, searchOpen, onSearchOpen, onUpdate, onReset } = props;
  /** Tugma bosilganda maydonga fokus (tafsilotdan qaytib qayta chizilganda — yo'q: fokus kartaga qaytadi) */
  const [focusSignal, setFocusSignal] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const extra = extraFilterCount(state);
  const showSearch = searchOpen || Boolean(state.q);
  return (
    <>
      <PageHeader
        title="Buyurtmalar"
        actions={
          <>
            <Button
              className="adm-od-icon-btn"
              aria-label="Buyurtma qidirish"
              aria-expanded={showSearch}
              onClick={() => {
                // Qidiruv faol bo'lsa maydon yopilmaydi (filtr ko'rinmay qolmasin) — fokus unga
                if (showSearch && !state.q) {
                  onSearchOpen(false);
                  return;
                }
                onSearchOpen(true);
                setFocusSignal((value) => value + 1);
              }}
              icon={<SearchIcon size={18} />}
            />
            <Button
              className="adm-od-icon-btn"
              aria-label={extra ? `Filtr, ${extra} ta tanlangan` : 'Filtr'}
              aria-haspopup="dialog"
              onClick={() => setFiltersOpen(true)}
              icon={<FilterIcon size={18} />}
            >
              <CountBadge count={extra} label={(n) => `${n} ta filtr`} className="adm-od-filter-count" />
            </Button>
          </>
        }
      />
      {showSearch ? (
        <SearchBox
          value={state.q}
          onSearch={(q) => onUpdate({ q }, { replace: true })}
          mobile
          focusSignal={focusSignal}
        />
      ) : null}
      {filtersSummary && (extra || state.q) ? (
        <p className="adm-od-summary">
          <SummaryText summary={filtersSummary} />
        </p>
      ) : null}
      <Drawer
        open={filtersOpen}
        placement="bottom"
        size="auto"
        title="Filtr"
        onClose={() => setFiltersOpen(false)}
        rootClassName="adm-od-sheet"
        closable={{ placement: 'end', 'aria-label': 'Yopish' }}
        footer={
          <div className="adm-od-dialog-actions">
            <Button onClick={onReset} disabled={!extra && !state.q}>
              Tozalash
            </Button>
            <Button type="primary" onClick={() => setFiltersOpen(false)}>
              {filtersSummary ? `${ordersCount(filtersSummary.total)}ni koʻrsatish` : 'Koʻrsatish'}
            </Button>
          </div>
        }
      >
        <FilterControls state={state} today={today} onChange={(patch) => onUpdate(patch)} stacked />
      </Drawer>
    </>
  );
}
