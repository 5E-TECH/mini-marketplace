import { Empty, Pagination, Spin, Table, type TablePaginationConfig, type TableProps } from 'antd';
import { useState, type Key, type ReactNode } from 'react';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { cardTableState } from './table-state';

export interface ResponsiveTableProps<T> extends TableProps<T> {
  /**
   * Telefonda (≤ 899 px) har bir qator karta bo'lib chiqadi. Berilmasa — jadval gorizontal suriladi.
   * Kartalar rejimida `pagination`, `onChange`, `loading` va `locale.emptyText` jadvaldagidek ishlaydi;
   * ustunlardagi saralash/filtr (`sortOrder`, `filteredValue` yoki `default…`) ham qo'llanadi — kartalarda ularni
   * o'zgartiradigan tugma yo'q, sahifa buni o'zi beradi (masalan filtrlar qatori).
   */
  renderCard?: (record: T, index: number) => ReactNode;
}

/** Ant Design jadvalining standart sahifa hajmi */
const DEFAULT_PAGE_SIZE = 10;

function keyOf<T>(record: T, index: number, rowKey: TableProps<T>['rowKey']): Key {
  if (typeof rowKey === 'function') return rowKey(record, index);
  const field = (rowKey ?? 'key') as keyof T;
  const value = record[field];
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' ? value : index;
}

/**
 * Jadval qaysi qatorlarni ko'rsatsa, kartalar ham shularni (antd Table qoidasi): ma'lumot jami sondan kam
 * bo'lsa — server sahifalashi, kelgan sahifa o'zi ko'rsatiladi; aks holda ro'yxat sahifalarga bo'linadi.
 */
function pageRows<T>(rows: readonly T[], current: number, pageSize: number, total: number): readonly T[] {
  if (rows.length < total && rows.length <= pageSize) return rows;
  return rows.slice((current - 1) * pageSize, current * pageSize);
}

function ResponsiveCards<T extends object>({
  renderCard,
  ...props
}: ResponsiveTableProps<T> & { renderCard: NonNullable<ResponsiveTableProps<T>['renderCard']> }) {
  const { rows, filters, sorter } = cardTableState(props.columns, props.dataSource ?? []);
  const config = props.pagination === false ? null : (props.pagination ?? {});
  const [inner, setInner] = useState(() => ({
    current: config?.defaultCurrent ?? 1,
    pageSize: config?.defaultPageSize ?? DEFAULT_PAGE_SIZE,
  }));
  const loading = typeof props.loading === 'object' ? Boolean(props.loading.spinning) : Boolean(props.loading);

  const pageSize = config?.pageSize ?? inner.pageSize;
  // antd: `total` berilmasa (yoki 0) — saralangan/filtrlangan qatorlar soni
  const total = config?.total && config.total > 0 ? config.total : rows.length;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(config?.current ?? inner.current, lastPage);
  const visible = config ? pageRows(rows, current, pageSize, total) : rows;

  const changePage = (page: number, size: number) => {
    setInner({ current: page, pageSize: size });
    config?.onChange?.(page, size);
    // antd kabi: sahifalash sozlamasidagi qiymatlar (funksiyalarsiz), joriy sahifa va hajm
    const pagination: TablePaginationConfig = Object.fromEntries(
      Object.entries(config ?? {}).filter(([, value]) => typeof value !== 'function'),
    );
    props.onChange?.(
      { ...pagination, current: page, pageSize: size, ...(config && 'total' in config ? { total } : {}) },
      filters,
      sorter,
      { action: 'paginate', currentDataSource: [...rows] },
    );
  };

  const { emptyText } = props.locale ?? {};
  const empty = typeof emptyText === 'function' ? emptyText() : emptyText;

  return (
    <div className="adm-cards-wrap">
      <Spin spinning={loading}>
        {visible.length ? (
          <ul className="adm-cards">
            {visible.map((record, index) => (
              <li key={keyOf(record, index, props.rowKey)}>{renderCard(record, index)}</li>
            ))}
          </ul>
        ) : (
          (empty ?? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />)
        )}
      </Spin>
      {config && total > 0 ? (
        <Pagination
          className="adm-cards-pagination"
          simple
          current={current}
          pageSize={pageSize}
          total={total}
          hideOnSinglePage={config.hideOnSinglePage}
          onChange={changePage}
        />
      ) : null}
    </div>
  );
}

/**
 * Ro'yxatlar uchun jadval (390 px qoidasi: «Jadvallar kartaga aylanadi yoki gorizontal suriladi»).
 *
 * @example
 * <ResponsiveTable rowKey="id" columns={columns} dataSource={orders}
 *   renderCard={(order) => <OrderCard order={order} />} pagination={{ current, pageSize, total }} onChange={onChange} />
 */
export function ResponsiveTable<T extends object>({ renderCard, ...props }: ResponsiveTableProps<T>) {
  const mobile = useIsMobile();
  if (!mobile || !renderCard) {
    return <Table<T> {...props} scroll={{ x: 'max-content', ...props.scroll }} />;
  }
  return <ResponsiveCards<T> {...props} renderCard={renderCard} />;
}
