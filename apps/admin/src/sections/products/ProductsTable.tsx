import { ConfigProvider, type TableColumnsType, type TableProps, type ThemeConfig } from 'antd';
import type { SortOrder } from 'antd/es/table/interface';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { BulkResult, ProductListItem, ProductSort } from '@/api/products';
import { ResponsiveTable } from '@/components/ResponsiveTable';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { RowActions, type ProductActions } from './actions';
import { formatNumber } from './format';
import { EditIcon } from './icons';
import { PAGE_SIZES, productPath, type ListState } from './list-query';
import { PriceCell, StatusPill, StockCell, Thumb } from './parts';

/**
 * Tanlangan qator — maketdagi och yashil. antd o'zi `colorPrimaryBg` dan hisoblaydi (to'q #1F3A2E dan kulrang chiqadi,
 * matn o'qilmaydi), CSS bilan esa antd qoidasini bosib bo'lmaydi — shuning uchun token.
 */
const TABLE_THEME: ThemeConfig = {
  components: { Table: { rowSelectedBg: '#F3F7F4', rowSelectedHoverBg: '#EAF1EC' } },
};

/**
 * Kategoriya va ko'rishlar ustunlari — keng oynada (≥ 1280 px). Torroq noutbukda (1200–1279 px ham) hamma ustun
 * sig'maydi: avval shu ikkisi yashiriladi — narx, qoldiq, holat va amallar doim ko'rinsin (kategoriya filtrda va
 * mahsulot formasida bor)
 */
const WIDE_TABLE_QUERY = '(min-width: 1280px)';
const WIDE_ONLY = new Set(['category', 'views']);

/** Ustun sarlavhasini bosib saralash → API `sort` (API'da har ustun uchun bitta yoki ikki yo'nalish bor) */
const COLUMN_SORTS: Record<string, { ascend?: ProductSort; descend?: ProductSort }> = {
  product: { ascend: 'name' },
  price: { ascend: 'price_asc', descend: 'price_desc' },
  stock: { ascend: 'stock' },
  views: { descend: 'views' },
};

function sortOrderOf(column: string, sort: ProductSort): SortOrder {
  const sorts = COLUMN_SORTS[column];
  if (sorts?.ascend === sort) return 'ascend';
  if (sorts?.descend === sort) return 'descend';
  return null;
}

const directions = (column: string): SortOrder[] =>
  (['ascend', 'descend'] as const).filter((order) => COLUMN_SORTS[column]?.[order]);

interface ProductsTableProps {
  state: ListState;
  items: ProductListItem[];
  total: number;
  loading: boolean;
  selectedIds: number[];
  onSelect(ids: number[], rows: ProductListItem[]): void;
  onChange(patch: Partial<ListState>): void;
  actions: ProductActions;
  onRowAction(result: BulkResult): void;
  empty: ReactNode;
}

/** Kompyuter: jadval (maket: AdminProducts) — tanlash, saralash, server sahifalashi */
export function ProductsTable(props: ProductsTableProps) {
  const { state, items, total, loading, selectedIds, onSelect, onChange, actions, onRowAction, empty } = props;
  const wide = useMediaQuery(WIDE_TABLE_QUERY);
  const sortable = (column: string) => ({
    sorter: true,
    sortOrder: sortOrderOf(column, state.sort),
    sortDirections: directions(column),
    showSorterTooltip: false,
  });

  const allColumns: TableColumnsType<ProductListItem> = [
    {
      key: 'product',
      title: 'Mahsulot',
      ...sortable('product'),
      // Uzun nom (200 belgigacha) ikki qatorda «…» bilan kesiladi, to'liq nomi — sichqoncha ustida (title)
      render: (_, item) => (
        <Link to={productPath(item.id)} className="adm-pl-product">
          <Thumb image={item.image} />
          <span className="adm-pl-product__text">
            <span className="adm-pl-product__name" title={item.nameUz}>
              {item.nameUz}
            </span>
            <span className="adm-pl-product__sku">{item.sku}</span>
          </span>
        </Link>
      ),
    },
    {
      key: 'category',
      title: 'Kategoriya',
      render: (_, item) =>
        item.category ? (
          <span className="adm-pl-category">{item.category.path ?? item.category.name}</span>
        ) : (
          <span className="adm-pl-none">Kategoriyasiz</span>
        ),
    },
    {
      key: 'price',
      title: 'Narx',
      align: 'right',
      className: 'adm-pl-nowrap',
      ...sortable('price'),
      render: (_, item) => <PriceCell item={item} />,
    },
    {
      key: 'stock',
      title: 'Qoldiq',
      align: 'right',
      // `nowrap` emas: «Buyurtma asosida» bir qatorda ustunni 94 → 136 px ga kengaytirib, 1 024–1 280 px da jadvalni
      // konteynerdan chiqarardi (amallar «…» kesilardi). Son bir qatorda, belgi tor joyda son ostida o'raladi (a2-rv-r1)
      ...sortable('stock'),
      render: (_, item) => <StockCell item={item} />,
    },
    { key: 'status', title: 'Holat', render: (_, item) => <StatusPill status={item.status} /> },
    {
      key: 'views',
      title: 'Koʻrishlar',
      align: 'right',
      ...sortable('views'),
      render: (_, item) => <span className="adm-pl-views">{formatNumber(item.viewCount)}</span>,
    },
    {
      key: 'actions',
      title: <span className="sr-only">Amallar</span>,
      align: 'right',
      className: 'adm-pl-nowrap adm-pl-actions',
      render: (_, item) => (
        <>
          <Link to={productPath(item.id)} className="adm-pl-icon-btn" aria-label={`Tahrirlash: ${item.nameUz}`}>
            <EditIcon size={18} />
          </Link>
          <RowActions item={item} actions={actions} onDone={onRowAction} />
        </>
      ),
    },
  ];
  const columns = wide ? allColumns : allColumns.filter((column) => !WIDE_ONLY.has(String(column.key)));

  const handleChange: TableProps<ProductListItem>['onChange'] = (pagination, _filters, sorter, extra) => {
    if (extra.action === 'sort') {
      const single = Array.isArray(sorter) ? sorter[0] : sorter;
      const order = single?.order;
      const sort = order ? COLUMN_SORTS[String(single?.columnKey)]?.[order] : undefined;
      onChange({ sort: sort ?? 'updated' });
      return;
    }
    if (extra.action === 'paginate') {
      const pageSize = pagination.pageSize ?? state.pageSize;
      onChange(pageSize === state.pageSize ? { page: pagination.current ?? 1 } : { pageSize, page: 1 });
    }
  };

  return (
    <ConfigProvider theme={TABLE_THEME}>
      <ResponsiveTable<ProductListItem>
        className="adm-pl-table"
        rowKey="id"
        // Jadval konteyner kengligida: uzun nom o'raladi, narx, qoldiq, holat va amallar ekrandan chiqib ketmaydi
        // (`max-content` da nom bir qatorda qolib, jadval 1 800 px gacha cho'zilardi); juda tor bo'lsagina suriladi
        scroll={{ x: true }}
        columns={columns}
        dataSource={items}
        loading={loading}
        onChange={handleChange}
        rowSelection={{
          selectedRowKeys: selectedIds,
          preserveSelectedRowKeys: true,
          columnWidth: 44,
          onChange: (keys, rows) =>
            onSelect(
              keys.map(Number),
              rows.filter((row): row is ProductListItem => Boolean(row)),
            ),
          getCheckboxProps: (item) => ({ 'aria-label': `Tanlash: ${item.nameUz}` }),
        }}
        pagination={{
          current: state.page,
          pageSize: state.pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: PAGE_SIZES.map(String),
          showTotal: (count, [from, to]) => `${formatNumber(count)} tadan ${from}–${to}`,
          placement: ['bottomEnd'],
        }}
        locale={{ emptyText: loading ? <div className="adm-pl-loading-space" /> : empty }}
      />
    </ConfigProvider>
  );
}
