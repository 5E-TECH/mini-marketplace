import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { AwaitingOrders, DashboardPeriod } from '@/api/dashboard';
import { ChevronRightIcon } from '@/components/icons';
import type { BlockState, RevenueValue, TodayValue, ViewsValue } from './data';
import { formatMoney, formatNumber, formatPercent, sinceLabel, tashkentDay } from './format';
import { AWAITING_URL, ordersUrl, PERIOD_ADJECTIVE, PERIOD_SHORT } from './links';
import { blockErrorText, retryLabel, Skeleton, useFitText } from './parts';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

interface KpiCardProps {
  label: string;
  value: ReactNode;
  /** Sig'dirish uchun — qiymat matni o'zgarsa shrift qayta o'lchanadi */
  valueText: string;
  hint?: ReactNode;
  to?: string;
  tone?: 'danger' | 'success';
  pending?: boolean;
}

function KpiCard({ label, value, valueText, hint, to, tone, pending }: KpiCardProps) {
  const valueRef = useFitText<HTMLSpanElement>(valueText);
  const body = (
    <>
      <span className="dash-kpi__label">{label}</span>
      <span ref={valueRef} className={cx('dash-kpi__value', tone && `dash-kpi__value--${tone}`)}>
        {value}
      </span>
      {hint ? <span className="dash-kpi__hint">{hint}</span> : null}
    </>
  );
  const className = cx('dash-kpi', to && 'dash-kpi--link', pending && 'dash-pending');
  return to ? (
    <Link to={to} className={className} aria-busy={pending || undefined}>
      {body}
    </Link>
  ) : (
    <div className={className} aria-busy={pending || undefined}>
      {body}
    </div>
  );
}

/** Karta yuklanmoqda yoki xato (xatoda — «—» va qayta urinish, qolgan kartalar ishlaydi) */
function KpiFallback({ label, state, onRetry }: { label: string; state: BlockState<unknown>; onRetry(): void }) {
  if (state.status === 'error') {
    return (
      <div className="dash-kpi dash-kpi--error" title={blockErrorText(state.error)}>
        <span className="dash-kpi__label">{label}</span>
        <span className="dash-kpi__value dash-kpi__value--empty">—</span>
        <span className="dash-kpi__hint">
          Yuklab boʻlmadi.{' '}
          <button type="button" className="dash-link-button" onClick={onRetry} aria-label={retryLabel(label)}>
            Qayta yuklash
          </button>
        </span>
      </div>
    );
  }
  return (
    <div className="dash-kpi" aria-busy="true">
      <span className="dash-kpi__label">{label}</span>
      <Skeleton lines={2} />
    </div>
  );
}

interface KpiProps<T> {
  state: BlockState<T>;
  /** Tanlangan davr (yuklanayotganda yoki xatoda ham sarlavha to'g'ri bo'lsin) */
  period: DashboardPeriod;
  mobile: boolean;
  onRetry(): void;
}

/** Ko'rsatilayotgan ma'lumot davri: tayyor bo'lsa — javobdagisi (boshqa davr yuklanayotganda ham mos), aks holda tanlangani */
const shownPeriod = (state: BlockState<{ period: { key: DashboardPeriod } }>, requested: DashboardPeriod) =>
  state.status === 'ready' ? state.value.period.key : requested;

export function TodayKpi({ state, onRetry }: Omit<KpiProps<TodayValue>, 'period' | 'mobile'>) {
  const label = 'Bugungi buyurtmalar';
  if (state.status !== 'ready') return <KpiFallback label={label} state={state} onRetry={onRetry} />;
  const { orders, yesterday, day } = state.value;
  const text = formatNumber(orders);
  return (
    <KpiCard
      label={label}
      value={text}
      valueText={text}
      hint={`Kecha: ${formatNumber(yesterday)}`}
      to={ordersUrl({ from: day, to: day })}
    />
  );
}

export function RevenueKpi({ state, period: requested, mobile, onRetry }: KpiProps<RevenueValue>) {
  const period = shownPeriod(state, requested);
  const label = mobile ? `Tushum · ${PERIOD_SHORT[period]}` : `${PERIOD_ADJECTIVE[period]} tushum`;
  if (state.status !== 'ready') return <KpiFallback label={label} state={state} onRetry={onRetry} />;
  const { amount, orders, cancelled, period: range } = state.value;
  const amountText = formatNumber(amount);
  const ordersText = `${formatNumber(orders)} ta buyurtma`;
  return (
    <KpiCard
      label={label}
      value={
        mobile ? (
          amountText
        ) : (
          <>
            {amountText}
            {'\u00A0'}
            <span className="dash-kpi__unit">soʻm</span>
          </>
        )
      }
      valueText={formatMoney(amount)}
      hint={
        mobile
          ? `soʻm · ${ordersText}`
          : cancelled > 0
            ? `${ordersText} · ${formatNumber(cancelled)} ta bekor`
            : ordersText
      }
      to={ordersUrl({ from: range.from, to: range.to })}
      pending={state.pending}
    />
  );
}

export function ViewsKpi({ state, period: requested, mobile, onRetry }: KpiProps<ViewsValue>) {
  const label = mobile ? `Koʻrishlar · ${PERIOD_SHORT[shownPeriod(state, requested)]}` : 'Mahsulot koʻrishlari';
  if (state.status !== 'ready') return <KpiFallback label={label} state={state} onRetry={onRetry} />;
  const text = formatNumber(state.value.views);
  return (
    <KpiCard
      label={label}
      value={text}
      valueText={text}
      hint={mobile ? 'mahsulot sahifalari' : `Konversiya ${formatPercent(state.value.conversion)}`}
      to="/products"
      pending={state.pending}
    />
  );
}

/** Telefonda alohida karta (maket: AdminMobileDashboard) */
export function ConversionKpi({ state, period, onRetry, linkTo }: KpiProps<ViewsValue> & { linkTo?: string }) {
  const label = `Konversiya · ${PERIOD_SHORT[shownPeriod(state, period)]}`;
  if (state.status !== 'ready') return <KpiFallback label={label} state={state} onRetry={onRetry} />;
  const text = formatPercent(state.value.conversion);
  return (
    <KpiCard
      label={label}
      value={text}
      valueText={text}
      tone={state.value.conversion === null ? undefined : 'success'}
      hint="koʻrishdan buyurtmaga"
      to={linkTo}
      pending={state.pending}
    />
  );
}

/** Desktop: «Javob kutayotgan» kartasi — «Yangi» filtrli ro'yxatga olib boradi (TC4) */
export function AwaitingKpi({ state, onRetry }: Omit<KpiProps<AwaitingOrders>, 'period' | 'mobile'>) {
  const label = 'Javob kutayotgan';
  if (state.status !== 'ready') return <KpiFallback label={label} state={state} onRetry={onRetry} />;
  const { count } = state.value;
  const text = formatNumber(count);
  return (
    <KpiCard
      label={label}
      value={text}
      valueText={text}
      tone={count > 0 ? 'danger' : undefined}
      hint={<span className="dash-kpi__more">Yangi buyurtmalarni koʻrish</span>}
      to={AWAITING_URL}
    />
  );
}

/** Telefon: birinchi ekrandagi katta tugma (S: «Kutayotgan buyurtma tugmasi birinchi ekranda») */
export function AwaitingBanner({ state, onRetry }: Omit<KpiProps<AwaitingOrders>, 'period' | 'mobile'>) {
  if (state.status === 'loading') {
    return (
      <div className="dash-awaiting dash-awaiting--loading" aria-busy="true">
        <span className="dash-awaiting__count" />
        <Skeleton lines={2} />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="dash-awaiting dash-awaiting--error">
        <span className="dash-awaiting__text">
          <span className="dash-awaiting__title">Javob kutayotgan buyurtmalar</span>
          <span className="dash-awaiting__hint">{blockErrorText(state.error)}</span>
        </span>
        <button
          type="button"
          className="dash-link-button"
          onClick={onRetry}
          aria-label={retryLabel('Javob kutayotgan')}
        >
          Qayta yuklash
        </button>
      </div>
    );
  }
  const { count, oldestAt } = state.value;
  const { checkedAt } = state.value;
  const since = count > 0 && oldestAt ? sinceLabel(oldestAt, tashkentDay(new Date(checkedAt))) : '';
  return (
    <Link to={AWAITING_URL} className={cx('dash-awaiting', count === 0 && 'dash-awaiting--clear')}>
      <span className="dash-awaiting__count">{count > 99 ? '99+' : count}</span>
      <span className="dash-awaiting__text">
        <span className="dash-awaiting__title">
          {count > 0 ? `Javob kutayotgan ${formatNumber(count)} ta buyurtma` : 'Javob kutayotgan buyurtma yoʻq'}
        </span>
        <span className="dash-awaiting__hint">
          {count > 0
            ? since
              ? `Eng eskisi — ${since} dan beri`
              : 'Yangi buyurtmalarni koʻrish'
            : 'Hammasiga javob berilgan'}
        </span>
      </span>
      <ChevronRightIcon size={20} />
    </Link>
  );
}
