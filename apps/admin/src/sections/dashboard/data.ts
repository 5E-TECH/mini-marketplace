import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchAwaitingOrders,
  fetchDashboard,
  type AwaitingOrders,
  type DashboardChartItem,
  type DashboardOrder,
  type DashboardPeriod,
  type DashboardSource,
  type DashboardSummary,
  type DashboardTopProduct,
} from '@/api/dashboard';

export const PERIODS: readonly { value: DashboardPeriod; label: string }[] = [
  { value: '7d', label: 'Soʻnggi 7 kun' },
  { value: '30d', label: 'Soʻnggi 30 kun' },
  { value: 'today', label: 'Bugun' },
];
export const DEFAULT_PERIOD: DashboardPeriod = '7d';

export const isPeriod = (value: unknown): value is DashboardPeriod =>
  value === 'today' || value === '7d' || value === '30d';

/** Bitta blokning holati. `pending` — boshqa davr yuklanmoqda, hozircha oldingisi (xira) ko'rinadi. */
export type BlockState<T> =
  { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; value: T; pending: boolean };

/** API javobining bir qismi kutilgan shaklda emas — faqat shu blok xato ko'rsatadi */
export class InvalidBlockError extends Error {
  override readonly name = 'InvalidBlockError';
  constructor() {
    super('Maʼlumot kutilgan koʻrinishda kelmadi');
  }
}

interface RemoteState<T, A> {
  data: T | null;
  error: unknown;
  /** Qaysi so'rov uchun javob (yoki xato) keldi; tanlangandan farq qilsa — yangisi yuklanmoqda */
  arg: A | undefined;
  /** «Qayta urinish» bosildi — javob kelguncha blok «yuklanmoqda» */
  retrying: boolean;
}

/** Xuddi shu so'rov shundan yaqinda yuborilgan bo'lsa va hali ketayotgan bo'lsa — qayta yuborilmaydi */
const REUSE_IN_FLIGHT_MS = 1_500;

interface Flight<A> {
  arg: A;
  startedAt: number;
  /** Ketayotgan so'rov eskiroq — tugagach yana bir marta so'raladi */
  again: boolean;
  /**
   * Yangi ma'lumot kerak bo'lib (menyudagi son o'zgardi, internet qaytdi) shu so'rov kutilyapti — u xato bersa,
   * yana bir marta so'raladi (aks holda raqamlar menyudan orqada qoladi)
   */
  retryOnError: boolean;
}

/**
 * So'rov holati: oxirgi muvaffaqiyatli javob, oxirgi xato va yuklanyaptimi. Boshqa davr tanlansa eski so'rov
 * bekor qilinadi (ekranda faqat oxirgisi). Orqa fonda yangilash (`refetch`) xato bersa, oldingi raqamlar qoladi;
 * xuddi shu so'rov ketayotgan bo'lsa bekor qilinmaydi (server ishini ikki marta qilmasin): u yangi bo'lsa —
 * o'sha kutiladi (xato bersa — yana bir marta), eskiroq bo'lsa — tugagach yana bir marta. `retry` — foydalanuvchi bosganda, javob kelguncha
 * blok «yuklanmoqda».
 */
function useRemote<T, A>(load: (arg: A, signal: AbortSignal) => Promise<T>, arg: A) {
  const [state, setState] = useState<RemoteState<T, A>>({ data: null, error: null, arg: undefined, retrying: false });
  const controller = useRef<AbortController | null>(null);
  const flight = useRef<Flight<A> | null>(null);
  const argRef = useRef(arg);
  const loadedAt = useRef(0);
  /** Ekrandagi javob bergan so'rov qachon yuborilgan (shundan keyingi o'zgarishlarni ko'rmagan) */
  const requestedAt = useRef(0);

  const start = useCallback(
    function run(value: A) {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      const mine: Flight<A> = { arg: value, startedAt: Date.now(), again: false, retryOnError: false };
      flight.current = mine;
      const finish = (update: (previous: RemoteState<T, A>) => RemoteState<T, A>, failed: boolean) => {
        flight.current = null;
        setState(update);
        if (mine.again || (failed && mine.retryOnError)) run(value);
      };
      load(value, current.signal).then(
        (data) => {
          if (current.signal.aborted) return;
          loadedAt.current = Date.now();
          requestedAt.current = mine.startedAt;
          finish(() => ({ data, error: null, arg: value, retrying: false }), false);
        },
        (error: unknown) => {
          if (current.signal.aborted) return;
          finish((previous) => ({ ...previous, error, arg: value, retrying: false }), true);
        },
      );
    },
    [load],
  );

  useEffect(() => {
    argRef.current = arg;
    start(arg);
    return () => controller.current?.abort();
  }, [arg, start]);

  /**
   * Shu so'rov ketmoqdami — unga qo'shiladi: eskiroq bo'lsa tugagach yana bir marta, yangi bo'lsa — u xato
   * bersa yana bir marta (bir so'rovga ko'pi bilan bitta qo'shimcha)
   */
  const joinFlight = useCallback(() => {
    const current = flight.current;
    if (!current || current.arg !== argRef.current) return false;
    if (Date.now() - current.startedAt >= REUSE_IN_FLIGHT_MS) current.again = true;
    else current.retryOnError = true;
    return true;
  }, []);

  const refetch = useCallback(() => {
    if (!joinFlight()) start(argRef.current);
  }, [joinFlight, start]);
  const retry = useCallback(() => {
    setState((previous) => ({ ...previous, retrying: true }));
    if (!joinFlight()) start(argRef.current);
  }, [joinFlight, start]);

  return {
    data: state.data,
    error: state.error,
    loading: state.arg !== arg || state.retrying,
    refetch,
    retry,
    loadedAt,
    requestedAt,
  };
}

export function useDashboard(period: DashboardPeriod) {
  return useRemote(fetchDashboard, period);
}

/** «Javob kutayotgan»: alohida so'rov — dashboard so'rovi xato bersa ham ishlaydi */
export function useAwaiting(withOldest: boolean) {
  return useRemote(fetchAwaitingOrders, withOldest);
}

interface Remote<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
}

/**
 * Blok holati:
 * - davrga bog'liq blok faqat tanlangan davr javobini ko'rsatadi; boshqa davr yuklanayotganda — oldingisi xira;
 * - davrga bog'liq bo'lmagan blok (bugungi buyurtmalar, so'nggi buyurtmalar) istalgan davr javobidan oladi —
 *   yangi davr so'rovi xato bersa ham ishlayveradi;
 * - javob qismi noto'g'ri bo'lsa — faqat shu blok xato.
 */
export function blockState<D, T>(
  remote: Remote<D>,
  pick: (data: D) => T | null,
  matches: (data: D) => boolean = () => true,
): BlockState<T> {
  const { data, error, loading } = remote;
  const resolve = (source: D, pending: boolean): BlockState<T> => {
    const value = pick(source);
    if (value !== null) return { status: 'ready', value, pending };
    // Buzilgan qism: yangi javob kutilayotgan bo'lsa (qayta yuklash, boshqa davr) — «yuklanmoqda», javob
    // kelganda qayta tekshiriladi (bosilgani ko'rinadi, natija — yana xato yoki tiklandi — alohida holat)
    return loading ? { status: 'loading' } : { status: 'error', error: new InvalidBlockError() };
  };
  if (data !== null && matches(data)) return resolve(data, false);
  if (loading) return data !== null ? resolve(data, true) : { status: 'loading' };
  if (error) return { status: 'error', error };
  return { status: 'loading' };
}

// --- javob qismlarini tekshirish ------------------------------------------------

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export type PeriodInfo = DashboardSummary['period'];

function periodOf(data: unknown): PeriodInfo | null {
  if (!isRecord(data) || !isRecord(data.period)) return null;
  const { key, from, to } = data.period;
  return isPeriod(key) && isDay(from) && isDay(to) ? (data.period as unknown as PeriodInfo) : null;
}

export interface TodayValue {
  orders: number;
  yesterday: number;
  /** Bugun (Toshkent) — ro'yxat filtri uchun */
  day: string;
}

export function pickToday(data: DashboardSummary): TodayValue | null {
  const period = periodOf(data);
  const today: unknown = data.today;
  if (!period || !isRecord(today) || !isNumber(today.orders) || !isNumber(today.yesterday)) return null;
  return { orders: today.orders, yesterday: today.yesterday, day: period.to };
}

export interface RevenueValue {
  amount: number;
  orders: number;
  cancelled: number;
  period: PeriodInfo;
}

export function pickRevenue(data: DashboardSummary): RevenueValue | null {
  const period = periodOf(data);
  const revenue: unknown = data.revenue;
  const orders: unknown = data.orders;
  if (!period || !isRecord(revenue) || !isRecord(orders) || !isNumber(revenue.amount) || !isNumber(orders.count)) {
    return null;
  }
  return {
    amount: revenue.amount,
    orders: orders.count,
    cancelled: isNumber(orders.cancelled) ? orders.cancelled : 0,
    period,
  };
}

export interface ViewsValue {
  views: number;
  /** Ko'rish yo'q — `null` («—») */
  conversion: number | null;
  period: PeriodInfo;
}

export function pickViews(data: DashboardSummary): ViewsValue | null {
  const period = periodOf(data);
  const views: unknown = data.views;
  const conversion: unknown = data.conversion;
  if (!period || !isRecord(views) || !isNumber(views.count) || !isRecord(conversion)) return null;
  const rate = conversion.rate;
  if (rate !== null && !isNumber(rate)) return null;
  return { views: views.count, conversion: rate, period };
}

export interface ChartValue {
  unit: 'hour' | 'day';
  items: DashboardChartItem[];
  total: number;
  period: PeriodInfo;
  /** Javob vaqti — soatlik grafikda «hozirgi soat» shundan */
  generatedAt: Date;
}

export function pickChart(data: DashboardSummary): ChartValue | null {
  const period = periodOf(data);
  const chart: unknown = data.chart;
  if (!period || !isRecord(chart) || !Array.isArray(chart.items)) return null;
  const unit = chart.unit === 'hour' ? 'hour' : 'day';
  const items: unknown[] = chart.items;
  const valid = items.every(
    (item) =>
      isRecord(item) &&
      typeof item.key === 'string' &&
      isNumber(item.orders) &&
      item.orders >= 0 &&
      (item.date === undefined || typeof item.date === 'string') &&
      (item.label === undefined || typeof item.label === 'string') &&
      (item.revenue === undefined || isNumber(item.revenue)),
  );
  if (!valid) return null;
  const list = items as DashboardChartItem[];
  const generatedAt = new Date(typeof data.generatedAt === 'string' ? data.generatedAt : Number.NaN);
  return {
    unit,
    items: list,
    total: list.reduce((sum, item) => sum + item.orders, 0),
    period,
    generatedAt: Number.isNaN(generatedAt.getTime()) ? new Date(`${period.to}T23:59:59+05:00`) : generatedAt,
  };
}

export interface SourcesValue {
  items: DashboardSource[];
  total: { orders: number; revenue: number };
  period: PeriodInfo;
}

export function pickSources(data: DashboardSummary): SourcesValue | null {
  const period = periodOf(data);
  const sources: unknown = data.sources;
  if (!period || !isRecord(sources) || !Array.isArray(sources.items) || !isRecord(sources.total)) return null;
  const items: unknown[] = sources.items;
  const valid = items.every(
    (item) => isRecord(item) && typeof item.key === 'string' && isNumber(item.orders) && isNumber(item.revenue),
  );
  const { orders, revenue } = sources.total;
  if (!valid || !isNumber(orders) || !isNumber(revenue)) return null;
  return { items: items as DashboardSource[], total: { orders, revenue }, period };
}

export interface TopProductsValue {
  items: DashboardTopProduct[];
  period: PeriodInfo;
}

export function pickTopProducts(data: DashboardSummary): TopProductsValue | null {
  const period = periodOf(data);
  const products: unknown = data.topProducts;
  if (!period || !Array.isArray(products)) return null;
  const items: unknown[] = products;
  const valid = items.every(
    (item) => isRecord(item) && isNumber(item.id) && typeof item.name === 'string' && isNumber(item.views),
  );
  return valid ? { items: items as DashboardTopProduct[], period } : null;
}

export interface LatestOrdersValue {
  items: DashboardOrder[];
  today: string;
}

export function pickLatestOrders(data: DashboardSummary): LatestOrdersValue | null {
  const period = periodOf(data);
  const orders: unknown = data.latestOrders;
  if (!period || !Array.isArray(orders)) return null;
  const items: unknown[] = orders;
  const valid = items.every(
    (item) => isRecord(item) && isNumber(item.id) && isNumber(item.total) && typeof item.createdAt === 'string',
  );
  return valid ? { items: items as DashboardOrder[], today: period.to } : null;
}

export const pickAwaiting = (data: AwaitingOrders): AwaitingOrders | null =>
  isNumber(data.count) && data.count >= 0 ? data : null;
