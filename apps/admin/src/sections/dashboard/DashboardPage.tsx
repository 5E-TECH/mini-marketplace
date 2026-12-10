import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { DashboardPeriod, DashboardSummary } from '@/api/dashboard';
import { SECTIONS } from '@/app/sections';
import { useAdmin } from '@/auth/session';
import { canAccess } from '@/auth/roles';
import { PageHeader } from '@/components/PageHeader';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { useNewOrders } from '@/layout/new-orders';
import { ChartBlock, LatestOrdersBlock, SourcesBlock, TopProductsBlock } from './Blocks';
import {
  blockState,
  DEFAULT_PERIOD,
  isPeriod,
  pickAwaiting,
  pickChart,
  pickLatestOrders,
  pickRevenue,
  pickSources,
  pickToday,
  pickTopProducts,
  pickViews,
  PERIODS,
  useAwaiting,
  useDashboard,
} from './data';
import { fullDayLabel, msUntilTashkentMidnight, tashkentDay, tashkentTime } from './format';
import { AwaitingBanner, AwaitingKpi, ConversionKpi, RevenueKpi, TodayKpi, ViewsKpi } from './Kpis';
import { adLinksUrl, NEW_PRODUCT_URL } from './links';
import { BlockBoundary, PlusIcon } from './parts';
import './dashboard.css';

/** Oyna qaytganda raqamlar shundan eski bo'lsa qayta so'raladi */
const STALE_AFTER_MS = 30_000;
/** Yarim tundan keyin shuncha kutib so'raladi (kompyuter soati serverdan biroz oldinda bo'lsa ham yangi kun) */
const MIDNIGHT_SLACK_MS = 30_000;
/** Javobdagi kun hali eski bo'lsa (so'rov xato yoki soat oldinda) — 1, 2, 4… daqiqada yana, ko'pi bilan 30 daqiqada */
const DAY_RETRY_MS = 60_000;
const DAY_RETRY_MAX_MS = 30 * 60_000;

/**
 * Dashboard (ADM-03): bugungi ish va reklama natijasi. Raqamlar — `GET /admin/dashboard` (BE-14),
 * «Javob kutayotgan» — alohida `GET /admin/orders?status=NEW` (shu blok dashboard so'rovidan mustaqil).
 * Davr `?period=today|7d|30d` da — yangilaganda yoki orqaga qaytganda saqlanadi.
 */
export default function DashboardPage() {
  const mobile = useIsMobile();
  const admin = useAdmin();
  const [params, setParams] = useSearchParams();
  const requested = params.get('period');
  const period: DashboardPeriod = isPeriod(requested) ? requested : DEFAULT_PERIOD;

  const dashboard = useDashboard(period);
  const awaiting = useAwaiting(mobile);
  const { refetch: refetchDashboard, retry: retryDashboard } = dashboard;
  const { refetch: refetchAwaiting, retry: retryAwaiting } = awaiting;
  const refreshAll = useCallback(() => {
    refetchDashboard();
    refetchAwaiting();
  }, [refetchDashboard, refetchAwaiting]);

  useAutoRefresh(refreshAll, dashboard.loadedAt, dashboard.data?.period?.to ?? null);
  // Ikkala javobda ham «Yangi» buyurtmalar soni bor — menyudagi son bilan bir manba (BE-14, `status=NEW`)
  useFollowNewOrders({
    data: dashboard.data,
    seen: dashboard.data?.awaiting?.count ?? null,
    failed: dashboard.error != null,
    requestedAt: dashboard.requestedAt,
    refetch: refetchDashboard,
  });
  useFollowNewOrders({
    data: awaiting.data,
    seen: awaiting.data?.count ?? null,
    failed: awaiting.error != null,
    requestedAt: awaiting.requestedAt,
    refetch: refetchAwaiting,
  });

  const matchesPeriod = (data: DashboardSummary) => data.period?.key === period;
  const today = blockState(dashboard, pickToday);
  const revenue = blockState(dashboard, pickRevenue, matchesPeriod);
  const views = blockState(dashboard, pickViews, matchesPeriod);
  const chart = blockState(dashboard, pickChart, matchesPeriod);
  const sources = blockState(dashboard, pickSources, matchesPeriod);
  const topProducts = blockState(dashboard, pickTopProducts, matchesPeriod);
  const latestOrders = blockState(dashboard, pickLatestOrders);
  const awaitingState = blockState(awaiting, pickAwaiting);

  const adLinksLink = canAccess(admin.role, SECTIONS.adLinks.roles) ? adLinksUrl(period) : undefined;
  const [openedOn] = useState(() => tashkentDay(new Date()));
  const generatedAt = dashboard.data ? new Date(dashboard.data.generatedAt) : null;
  const fresh = generatedAt && !Number.isNaN(generatedAt.getTime()) ? generatedAt : null;
  // Kun javobdan (server vaqti; yarim tunda ham to'g'ri), javob kelguncha — ochilgan kun
  const day = dashboard.data?.period?.to ?? openedOn;
  const description = [fullDayLabel(day, day), fresh ? `yangilandi ${tashkentTime(fresh)}` : null]
    .filter(Boolean)
    .join(' · ');

  const periodSelect = (
    <select
      className="dash-period"
      aria-label="Davr"
      value={period}
      onChange={(event) => {
        const next = event.target.value;
        setParams(
          (current) => {
            const updated = new URLSearchParams(current);
            if (next === DEFAULT_PERIOD) updated.delete('period');
            else updated.set('period', next);
            return updated;
          },
          { replace: true },
        );
      }}
    >
      {PERIODS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );

  const kpi = { period, mobile, onRetry: retryDashboard };

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={description}
        actions={
          <>
            {periodSelect}
            {mobile ? null : (
              <Link to={NEW_PRODUCT_URL} className="dash-add">
                <PlusIcon />
                Mahsulot qoʻshish
              </Link>
            )}
          </>
        }
      />

      {mobile ? <AwaitingBanner state={awaitingState} onRetry={retryAwaiting} /> : null}

      <div className={mobile ? 'dash-kpis dash-kpis--mobile' : 'dash-kpis'}>
        <TodayKpi state={today} onRetry={retryDashboard} />
        <RevenueKpi state={revenue} {...kpi} />
        {mobile ? null : <AwaitingKpi state={awaitingState} onRetry={retryAwaiting} />}
        <ViewsKpi state={views} {...kpi} />
        {mobile ? <ConversionKpi state={views} {...kpi} linkTo={adLinksLink} /> : null}
      </div>

      <div className="dash-row">
        <BlockBoundary
          className="dash-block dash-block--chart"
          title="Buyurtmalar grafigi"
          resetKey={dashboard.data}
          onRetry={retryDashboard}
        >
          <ChartBlock state={chart} {...kpi} />
        </BlockBoundary>
        <BlockBoundary
          className="dash-block dash-block--sources"
          title="Reklama manbalari"
          resetKey={dashboard.data}
          onRetry={retryDashboard}
        >
          <SourcesBlock state={sources} {...kpi} detailsUrl={adLinksLink} />
        </BlockBoundary>
      </div>

      <div className="dash-row">
        {mobile ? null : (
          <BlockBoundary
            className="dash-block dash-block--table"
            title="Soʻnggi buyurtmalar"
            resetKey={dashboard.data}
            onRetry={retryDashboard}
          >
            <LatestOrdersBlock state={latestOrders} onRetry={retryDashboard} />
          </BlockBoundary>
        )}
        <BlockBoundary
          className="dash-block dash-block--top"
          title="Eng koʻp koʻrilgan"
          resetKey={dashboard.data}
          onRetry={retryDashboard}
        >
          <TopProductsBlock state={topProducts} {...kpi} />
        </BlockBoundary>
      </div>

      {mobile ? (
        <>
          <Link to={NEW_PRODUCT_URL} className="dash-fab">
            <PlusIcon size={20} />
            Mahsulot qoʻshish
          </Link>
          <div className="dash-fab-space" aria-hidden="true" />
        </>
      ) : null}
    </>
  );
}

interface Follower {
  /** Ekrandagi javob (yangisi kelganini bilish uchun) */
  data: unknown;
  /** Shu javob ko'rgan «Yangi» buyurtmalar soni */
  seen: number | null;
  /** Oxirgi so'rov yiqilgan (ekranda eski javob) */
  failed: boolean;
  requestedAt: { readonly current: number };
  refetch(): void;
}

/**
 * Yangi buyurtma kelganda raqamlar o'zi yangilanadi (TC6): menyudagi «yangi buyurtmalar» soni (har 30 s
 * tekshiriladi) o'zgarsa — javob qayta so'raladi, agar u shu sonni ko'rmagan bo'lsa yoki oxirgi so'rovi yiqilgan
 * bo'lsa (son keyin eski qiymatiga qaytsa ham — eski raqamlar qolib ketmasin). Javob allaqachon shu sonni
 * ko'rgan bo'lsa (oyna qaytganda yoki internet tiklanganda menyu bilan birga so'ralgan) — ikkinchi marta
 * so'ralmaydi; so'rov hali ketayotgan bo'lsa — unga qo'shiladi. U son o'zgarishidan oldin yuborilgan bo'lib,
 * yangi sonni ko'rmagan bo'lsa — kelgach yana bir marta (o'shandan keyingi so'rov yetadi).
 */
function useFollowNewOrders({ data, seen, failed, requestedAt, refetch }: Follower) {
  const { count } = useNewOrders();
  /** Oxirgi ma'lum son va u qachon o'zgargani (birinchi marta bilinganda — 0) */
  const change = useRef<{ value: number | null; at: number }>({ value: count, at: 0 });
  useEffect(() => {
    const previous = change.current;
    if (previous.value === count) return;
    const known = previous.value !== null && count !== null;
    change.current = { value: count, at: known ? Date.now() : 0 };
    if (known && (failed || seen !== count)) refetch();
  }, [count, failed, seen, refetch]);

  useEffect(() => {
    const { value, at } = change.current;
    if (data === null || value === null || !at || seen === value || requestedAt.current >= at) return;
    refetch();
  }, [data, seen, requestedAt, refetch]);
}

/**
 * Oyna qaytganda (raqamlar 30 s dan eski bo'lsa) va internet qaytganda — hammasi qayta so'raladi. Toshkent yarim
 * tunida: javobdagi kun bugundan orqada qolsa — kun almashmaguncha qayta so'raladi, ochiq turgan dashboard'da
 * kechagi raqamlar «Bugun» bo'lib qolmasin.
 */
function useAutoRefresh(refresh: () => void, loadedAt: { readonly current: number }, dataDay: string | null) {
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - loadedAt.current >= STALE_AFTER_MS) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refresh);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refresh);
    };
  }, [refresh, loadedAt]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const behind = () => dataDay !== null && dataDay < tashkentDay(new Date());
    const arm = () => {
      const delay = behind()
        ? Math.min(DAY_RETRY_MS * 2 ** Math.max(0, attempts - 1), DAY_RETRY_MAX_MS)
        : msUntilTashkentMidnight(Date.now()) + MIDNIGHT_SLACK_MS;
      timer = setTimeout(() => {
        if (behind()) {
          attempts += 1;
          refresh();
        }
        arm();
      }, delay);
    };
    arm();
    return () => clearTimeout(timer);
  }, [dataDay, refresh]);
}
