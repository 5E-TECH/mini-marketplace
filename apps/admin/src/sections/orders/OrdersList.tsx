import type { TableColumnsType } from 'antd';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { OrderListItem } from '@/api/orders';
import { ResponsiveTable } from '@/components/ResponsiveTable';
import { formatMoney, formatPhone, listTime, ordersCount, STATUS_LABEL, utmText } from './format';
import { orderPath, PAGE_SIZES } from './list-query';
import { SourceBadge, StatusPill, UtmLabel } from './parts';

interface OrdersListProps {
  items: OrderListItem[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  /** Ochiq buyurtma (qator ajralib turadi) */
  selectedId: number | null;
  /** Hozirgina kelgan buyurtmalar (bir necha soniya ajralib turadi) */
  arrived: ReadonlySet<number>;
  /** Ro'yxat filtri (`?status=…`) — tafsilot manzilida ham saqlanadi */
  search: string;
  today: string;
  onOpen(id: number): void;
  onPage(page: number, pageSize: number): void;
  empty: ReactNode;
}

const cardLabel = (order: OrderListItem) =>
  `Buyurtma #${order.number}, ${order.customerName}, ${formatMoney(order.total)}, ${STATUS_LABEL[order.status]}`;

/** Oddiy bosish — ilova ichida (tafsilot paneli); Ctrl/⌘ yoki o'rta tugma — brauzerning o'zi (yangi oyna) */
const plainClick = (event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * Buyurtmalar: kompyuterda jadval (maket: AdminOrders — raqam, mijoz, summa, manba, holat, vaqt), telefonda
 * kartochkalar (maket: AdminMobile). Server sahifalashi — 10 000 buyurtmada ham bir sahifa (20 qator) chiziladi.
 */
export function OrdersList(props: OrdersListProps) {
  const { items, total, page, pageSize, loading, selectedId, arrived, search, today, onOpen, onPage, empty } = props;

  const columns: TableColumnsType<OrderListItem> = [
    {
      key: 'number',
      title: 'Raqam',
      className: 'adm-od-col-number',
      render: (_, order) => (
        <Link
          to={orderPath(order.id, search)}
          className="adm-od-number"
          data-order-link={order.id}
          aria-current={order.id === selectedId ? 'true' : undefined}
          aria-label={`Buyurtma #${order.number}: tafsilot`}
          onClick={(event) => {
            if (!plainClick(event)) return;
            event.preventDefault();
            onOpen(order.id);
          }}
        >
          #{order.number}
        </Link>
      ),
    },
    {
      key: 'customer',
      title: 'Mijoz',
      render: (_, order) => (
        <>
          <div className="adm-od-name">{order.customerName}</div>
          <div className="adm-od-phone">{formatPhone(order.customerPhone)}</div>
        </>
      ),
    },
    {
      key: 'total',
      title: 'Summa',
      align: 'right',
      className: 'adm-od-col-sum',
      render: (_, order) => <span className="adm-od-sum">{formatMoney(order.total)}</span>,
    },
    {
      key: 'source',
      title: 'Manba',
      className: 'adm-od-col-source',
      render: (_, order) => (
        <span className="adm-od-source">
          <UtmLabel utm={order.utm} />
          <SourceBadge source={order.source} />
        </span>
      ),
    },
    {
      key: 'status',
      title: 'Holat',
      render: (_, order) => <StatusPill status={order.status} />,
    },
    {
      key: 'time',
      title: 'Vaqt',
      align: 'right',
      className: 'adm-od-col-time',
      render: (_, order) => (
        <time dateTime={order.createdAt} className="adm-od-time">
          {/* Tor jadvalda «Bugun,» / «12:04» ikki qatorga bo'linadi, lekin so'z ichida («21-noyabr») bo'linmaydi */}
          {listTime(order.createdAt, today)
            .split(' ')
            .map((word, index) => (
              <Fragment key={index}>
                {index ? ' ' : null}
                <span className="adm-od-time__word">{word}</span>
              </Fragment>
            ))}
        </time>
      ),
    },
  ];

  const renderCard = (order: OrderListItem) => (
    <Link
      to={orderPath(order.id, search)}
      state={{ fromList: true }}
      data-order-link={order.id}
      className={arrived.has(order.id) ? 'adm-od-card adm-od-card--arrived' : 'adm-od-card'}
      aria-label={cardLabel(order)}
    >
      <span className="adm-od-card__row">
        <span className="adm-od-card__number">#{order.number}</span>
        <StatusPill status={order.status} />
      </span>
      <span className="adm-od-card__row adm-od-card__row--main">
        <span className="adm-od-card__name">{order.customerName}</span>
        <span className="adm-od-card__sum">{formatMoney(order.total)}</span>
      </span>
      <span className="adm-od-card__row adm-od-card__row--meta">
        <span className="adm-od-card__source">
          <span className="adm-od-chip-source">{utmText(order.utm)}</span>
          <SourceBadge source={order.source} />
        </span>
        <time dateTime={order.createdAt}>{listTime(order.createdAt, today)}</time>
      </span>
    </Link>
  );

  return (
    <ResponsiveTable<OrderListItem>
      className="adm-od-table"
      rowKey="id"
      size="middle"
      // Panel ochiq bo'lsa ham ustunlar sig'sin (`max-content` — keng jadval, o'ngda «Vaqt» kesilardi); juda tor
      // bo'lsagina gorizontal suriladi
      scroll={{ x: true }}
      columns={columns}
      dataSource={items}
      loading={loading}
      renderCard={renderCard}
      rowClassName={(order) =>
        [
          'adm-od-row',
          order.id === selectedId ? 'adm-od-row--selected' : '',
          arrived.has(order.id) ? 'adm-od-row--arrived' : '',
        ]
          .filter(Boolean)
          .join(' ')
      }
      onRow={(order) => ({
        onClick: (event) => {
          // Havola o'zi ochadi; matnni belgilash (nusxalash) ham tafsilotni ochmasin
          if ((event.target as Element).closest('a, button') || window.getSelection()?.toString()) return;
          onOpen(order.id);
        },
      })}
      locale={{ emptyText: empty }}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: true,
        pageSizeOptions: PAGE_SIZES.map(String),
        showTotal: (count) => ordersCount(count),
        hideOnSinglePage: false,
        onChange: onPage,
      }}
    />
  );
}
