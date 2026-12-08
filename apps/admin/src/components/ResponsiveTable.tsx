import { Empty, Pagination, Spin, Table, type TableProps } from 'antd';
import type { Key, ReactNode } from 'react';
import { useIsMobile } from '@/hooks/useMediaQuery';

export interface ResponsiveTableProps<T> extends TableProps<T> {
  /**
   * Telefonda (≤ 899 px) har bir qator karta bo'lib chiqadi. Berilmasa — jadval gorizontal suriladi.
   * Kartalar rejimida `pagination` obyekt bo'lsa (server sahifalashi: current/pageSize/total/onChange) pastda chiqadi.
   */
  renderCard?: (record: T, index: number) => ReactNode;
}

function keyOf<T>(record: T, index: number, rowKey: TableProps<T>['rowKey']): Key {
  if (typeof rowKey === 'function') return rowKey(record, index);
  const field = (rowKey ?? 'key') as keyof T;
  const value = record[field];
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' ? value : index;
}

/**
 * Ro'yxatlar uchun jadval (390 px qoidasi: «Jadvallar kartaga aylanadi yoki gorizontal suriladi»).
 *
 * @example
 * <ResponsiveTable rowKey="id" columns={columns} dataSource={orders}
 *   renderCard={(order) => <OrderCard order={order} />} pagination={{ current, pageSize, total, onChange }} />
 */
export function ResponsiveTable<T extends object>({ renderCard, ...props }: ResponsiveTableProps<T>) {
  const mobile = useIsMobile();

  if (!mobile || !renderCard) {
    return <Table<T> {...props} scroll={{ x: 'max-content', ...props.scroll }} />;
  }

  const rows = props.dataSource ?? [];
  const loading = typeof props.loading === 'object' ? Boolean(props.loading.spinning) : Boolean(props.loading);
  const pagination = props.pagination && typeof props.pagination === 'object' ? props.pagination : null;

  return (
    <div className="adm-cards-wrap">
      <Spin spinning={loading}>
        {rows.length ? (
          <ul className="adm-cards">
            {rows.map((record, index) => (
              <li key={keyOf(record, index, props.rowKey)}>{renderCard(record, index)}</li>
            ))}
          </ul>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
        )}
      </Spin>
      {pagination ? (
        <Pagination
          className="adm-cards-pagination"
          simple
          current={pagination.current}
          pageSize={pagination.pageSize}
          total={pagination.total}
          onChange={pagination.onChange}
        />
      ) : null}
    </div>
  );
}
