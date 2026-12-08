import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { DashboardPeriod, DashboardSource } from '@/api/dashboard';
import type { BlockState, ChartValue, LatestOrdersValue, SourcesValue, TopProductsValue } from './data';
import { formatMoney, formatNumber, orderTime, shortName } from './format';
import { orderUrl, PERIOD_SHORT, PERIOD_TITLE, productUrl } from './links';
import { chartPeakText, OrdersChart } from './OrdersChart';
import { BlockError, Skeleton, useRetryFocus } from './parts';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

const DIRECT = 'Toʻgʻridan-toʻgʻri';

interface DashBlockProps<T> {
  id: string;
  title: string;
  /** Sarlavha yonida (o'ngda): havola yoki qisqa izoh */
  aside?: ReactNode | ((value: T) => ReactNode);
  className?: string;
  state: BlockState<T>;
  /** Davrga bog'liq blok: davr almashsa «Qayta yuklash» natijasi fokusni ko'chirmaydi */
  period?: DashboardPeriod;
  onRetry(): void;
  skeleton?: ReactNode;
  children(value: T): ReactNode;
}

/** Dashboard bloki: sarlavha va holat (yuklanmoqda / xato / tayyor). Xato faqat shu blok ichida. */
function DashBlock<T>({ id, title, aside, className, state, period, onRetry, skeleton, children }: DashBlockProps<T>) {
  const headingId = `dash-${id}-title`;
  const pending = state.status === 'ready' && state.pending;
  const focus = useRetryFocus<HTMLHeadingElement>(state, onRetry, period);
  const asideNode = typeof aside === 'function' ? (state.status === 'ready' ? aside(state.value) : null) : aside;
  return (
    <section
      className={cx('dash-block', className, pending && 'dash-pending')}
      aria-labelledby={headingId}
      aria-busy={state.status === 'loading' || pending || undefined}
    >
      <div className="dash-block__head">
        <h2 id={headingId} ref={focus.readyRef} className="dash-block__title" tabIndex={-1}>
          {title}
        </h2>
        {asideNode ? <span className="dash-block__aside">{asideNode}</span> : null}
      </div>
      {state.status === 'loading' ? (
        (skeleton ?? <Skeleton lines={4} />)
      ) : state.status === 'error' ? (
        <BlockError error={state.error} what={title} onRetry={focus.retry} retryRef={focus.retryRef} />
      ) : (
        children(state.value)
      )}
    </section>
  );
}

const shownPeriod = (state: BlockState<{ period: { key: DashboardPeriod } }>, requested: DashboardPeriod) =>
  state.status === 'ready' ? state.value.period.key : requested;

interface BlockProps<T> {
  state: BlockState<T>;
  period: DashboardPeriod;
  mobile: boolean;
  onRetry(): void;
}

// --- grafik ----------------------------------------------------------------------

export function ChartBlock({ state, period, mobile, onRetry }: BlockProps<ChartValue>) {
  return (
    <DashBlock
      id="chart"
      className="dash-block--chart"
      title={`Buyurtmalar · ${PERIOD_TITLE[shownPeriod(state, period)]}`}
      aside={(value: ChartValue) => (mobile ? `jami ${formatNumber(value.total)} ta` : chartPeakText(value))}
      state={state}
      period={period}
      onRetry={onRetry}
      skeleton={<Skeleton height={mobile ? 196 : 262} />}
    >
      {(value) => <OrdersChart key={`${value.period.key}:${value.period.to}`} value={value} mobile={mobile} />}
    </DashBlock>
  );
}

// --- reklama manbalari -------------------------------------------------------------

/** Shundan ko'p manba bo'lsa qolganlari bitta «Boshqa manbalar» qatoriga yig'iladi (yig'indi o'zgarmaydi — TC3) */
export const MAX_SOURCES = 5;

interface SourceRow {
  key: string;
  name: string;
  campaign: string | null;
  orders: number;
  revenue: number;
  /** Buyurtmalardagi ulushi, % */
  share: number;
}

export function sourceRows(value: SourcesValue): SourceRow[] {
  const total = value.total.orders;
  const share = (orders: number) => (total > 0 ? (orders / total) * 100 : 0);
  const toRow = (item: DashboardSource): SourceRow => ({
    key: item.key,
    name: item.source ?? DIRECT,
    campaign: item.source ? item.campaign : null,
    orders: item.orders,
    revenue: item.revenue,
    share: share(item.orders),
  });
  if (value.items.length <= MAX_SOURCES + 1) return value.items.map(toRow);
  const rest = value.items.slice(MAX_SOURCES);
  const orders = rest.reduce((sum, item) => sum + item.orders, 0);
  return [
    ...value.items.slice(0, MAX_SOURCES).map(toRow),
    {
      key: 'rest',
      name: 'Boshqa manbalar',
      campaign: `${rest.length} ta`,
      orders,
      revenue: rest.reduce((sum, item) => sum + item.revenue, 0),
      share: share(orders),
    },
  ];
}

const sharePercent = (share: number) => `${Math.round(share)}%`;

export function SourcesBlock({
  state,
  period,
  mobile,
  onRetry,
  detailsUrl,
}: BlockProps<SourcesValue> & { detailsUrl?: string }) {
  return (
    <DashBlock
      id="sources"
      className="dash-block--sources"
      title="Reklama manbalari"
      aside={
        detailsUrl ? (
          <Link to={detailsUrl} className="dash-block__link" aria-label="Batafsil: reklama manbalari">
            Batafsil
          </Link>
        ) : null
      }
      state={state}
      period={period}
      onRetry={onRetry}
    >
      {(value) =>
        value.items.length === 0 ? (
          <p className="dash-empty">Bu davrda buyurtma yoʻq.</p>
        ) : (
          <>
            <ul className="dash-sources">
              {sourceRows(value).map((row) => (
                <li key={row.key} className="dash-src">
                  <div className="dash-src__line">
                    <span className="dash-src__name">
                      <strong>{row.name}</strong>
                      {row.campaign ? <span className="dash-src__campaign"> {row.campaign}</span> : null}
                    </span>
                    {mobile ? (
                      <strong className="dash-src__nums">{formatNumber(row.orders)} ta</strong>
                    ) : (
                      <span className="dash-src__nums">
                        <strong>{formatNumber(row.orders)}</strong>
                        <span className="dash-muted"> · {formatNumber(row.revenue)}</span>
                        <span className="sr-only"> soʻm, {sharePercent(row.share)}</span>
                      </span>
                    )}
                  </div>
                  {mobile ? (
                    <div className="dash-src__line dash-src__line--bar">
                      <span className="dash-src__bar" aria-hidden="true">
                        <span style={{ width: `${row.share}%` }} />
                      </span>
                      <span className="dash-src__money">
                        {formatMoney(row.revenue)} · {sharePercent(row.share)}
                      </span>
                    </div>
                  ) : (
                    <span className="dash-src__bar" aria-hidden="true">
                      <span style={{ width: `${row.share}%` }} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <p className="dash-note">
              Buyurtmalar UTM belgilari boʻyicha. Jami {formatNumber(value.total.orders)} ta,{' '}
              {formatMoney(value.total.revenue)}.
            </p>
          </>
        )
      }
    </DashBlock>
  );
}

// --- eng ko'p ko'rilgan mahsulotlar -----------------------------------------------

const PRODUCT_STATUS: Record<string, string> = { DRAFT: 'Qoralama', HIDDEN: 'Yashirin' };

export function TopProductsBlock({ state, period, mobile, onRetry }: BlockProps<TopProductsValue>) {
  return (
    <DashBlock
      id="top"
      className="dash-block--top"
      title={mobile ? 'Eng koʻp koʻrilgan' : 'Eng koʻp koʻrilgan mahsulotlar'}
      aside={mobile ? PERIOD_SHORT[shownPeriod(state, period)] : null}
      state={state}
      period={period}
      onRetry={onRetry}
    >
      {(value) =>
        value.items.length === 0 ? (
          <p className="dash-empty">Bu davrda mahsulot koʻrilmagan.</p>
        ) : (
          <ol className={mobile ? 'dash-top-list dash-top-list--mobile' : 'dash-top-list'}>
            {value.items.slice(0, mobile ? 3 : 5).map((product, index) => {
              const status = PRODUCT_STATUS[product.status];
              const numbers = `${formatNumber(product.views)} koʻrish · ${formatNumber(product.orders)} buyurtma`;
              return (
                <li key={product.id}>
                  <Link to={productUrl(product.id)} className="dash-top">
                    {mobile ? <span className="dash-top__rank">{index + 1}</span> : null}
                    <span className="dash-top__thumb">
                      {product.thumbnailUrl ? (
                        <img src={product.thumbnailUrl} alt="" width={40} height={48} loading="lazy" decoding="async" />
                      ) : null}
                    </span>
                    <span className="dash-top__main">
                      <span className="dash-top__name">
                        {product.name}
                        {status ? <span className="dash-top__status"> · {status}</span> : null}
                      </span>
                      {mobile ? <span className="dash-top__meta">{numbers}</span> : null}
                    </span>
                    {mobile ? null : (
                      <span className="dash-top__nums">
                        {formatNumber(product.views)} koʻrish
                        <br />
                        <strong>{formatNumber(product.orders)} buyurtma</strong>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        )
      }
    </DashBlock>
  );
}

// --- so'nggi buyurtmalar (desktop) ----------------------------------------------

/** «instagram / kuzgi_aksiya» → «instagram»; UTMsiz → «toʻgʻridan-toʻgʻri» (maketdagi «Manba» ustuni) */
export function sourceOfUtm(utm: string): string {
  if (!utm || /^to.g.ridan-to.g.ri$/i.test(utm)) return 'toʻgʻridan-toʻgʻri';
  return utm.split(' / ')[0] ?? utm;
}

export function LatestOrdersBlock({ state, onRetry }: Omit<BlockProps<LatestOrdersValue>, 'period' | 'mobile'>) {
  return (
    <DashBlock
      id="latest"
      className="dash-block--table"
      title="Soʻnggi buyurtmalar"
      aside={
        // Nom ko'rinadigan so'zdan boshlanadi — ovoz bilan «Barchasi» deyilsa ham topiladi (WCAG 2.5.3)
        <Link to="/orders" className="dash-block__link" aria-label="Barchasi: buyurtmalar roʻyxati">
          Barchasi
        </Link>
      }
      state={state}
      onRetry={onRetry}
      skeleton={
        <div className="dash-pad">
          <Skeleton lines={5} />
        </div>
      }
    >
      {(value) =>
        value.items.length === 0 ? (
          <p className="dash-empty dash-pad">Hali buyurtma yoʻq.</p>
        ) : (
          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th scope="col">Raqam</th>
                  <th scope="col">Mijoz</th>
                  <th scope="col" className="dash-num">
                    Summa
                  </th>
                  <th scope="col">Manba</th>
                  <th scope="col">Holat</th>
                  <th scope="col" className="dash-num">
                    Vaqt
                  </th>
                </tr>
              </thead>
              <tbody>
                {value.items.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <Link to={orderUrl(order.id)} className="dash-table__id">
                        #{order.number}
                      </Link>
                    </td>
                    <td title={order.customerName}>{shortName(order.customerName)}</td>
                    <td className="dash-num dash-nowrap">{formatMoney(order.total)}</td>
                    <td className="dash-muted" title={order.utm}>
                      {sourceOfUtm(order.utm)}
                    </td>
                    <td>
                      <span className={`dash-status dash-status--${order.status}`}>{order.statusLabel}</span>
                    </td>
                    <td className="dash-num dash-muted dash-nowrap">{orderTime(order.createdAt, value.today)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    </DashBlock>
  );
}
