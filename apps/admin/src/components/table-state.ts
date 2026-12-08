import type { TableProps } from 'antd';
import type {
  ColumnFilterItem,
  ColumnGroupType,
  ColumnType,
  CompareFn,
  FilterValue,
  SorterResult,
  SortOrder,
} from 'antd/es/table/interface';
import type { Key } from 'react';

/**
 * Telefon kartalari uchun antd Table'ning saralash va filtr qoidalari (antd 6 `useSorter` / `useFilter`):
 * kartalar jadval ko'rsatadigan qatorlarni shu tartibda ko'rsatadi, `onChange` ga ham jadval beradigan
 * `filters` va `sorter` boradi. Kartalarda ustun sarlavhasi (saralash/filtr tugmasi) yo'q, shuning uchun holat
 * ustunlardan olinadi: boshqariladigan `sortOrder` / `filteredValue`, bo'lmasa `defaultSortOrder` / `defaultFilteredValue`.
 * Ichma-ich qatorlar (`children`) saralanmaydi va filtrlanmaydi — kartalar faqat yuqori darajani ko'rsatadi.
 */

type Column<T> = ColumnType<T> | ColumnGroupType<T>;
type Columns<T> = TableProps<T>['columns'];

interface SortState<T> {
  column: Column<T>;
  order: SortOrder;
  priority: number | false;
}

interface FilterState<T> {
  column: ColumnType<T>;
  key: Key;
  keys: FilterValue | null | undefined;
}

export interface CardTableState<T> {
  /** Saralangan va filtrlangan qatorlar (sahifalashdan oldin) — `currentDataSource` */
  rows: readonly T[];
  filters: Record<string, FilterValue | null>;
  sorter: SorterResult<T> | SorterResult<T>[];
}

function eachColumn<T>(columns: Columns<T>, visit: (column: Column<T>, pos: string) => void, parent?: string): void {
  (columns ?? []).forEach((column, index) => {
    const pos = parent ? `${parent}-${index}` : `${index}`;
    visit(column, pos);
    if ('children' in column && column.children) eachColumn(column.children, visit, pos);
  });
}

function columnKey<T>(column: Column<T>, pos: string): Key {
  if (column.key !== undefined && column.key !== null) return column.key;
  const { dataIndex } = column as ColumnType<T>;
  if (dataIndex) return Array.isArray(dataIndex) ? dataIndex.join('.') : (dataIndex as Key);
  return pos;
}

function compareOf<T>(sorter: Column<T>['sorter']): CompareFn<T> | null {
  if (typeof sorter === 'function') return sorter;
  if (sorter && typeof sorter === 'object' && sorter.compare) return sorter.compare;
  return null;
}

function sortStates<T>(columns: Columns<T>): SortState<T>[] {
  const collect = (withDefaults: boolean) => {
    const states: SortState<T>[] = [];
    eachColumn(columns, (column) => {
      const group = 'children' in column && Boolean(column.children);
      if (!group && !column.sorter) return;
      const priority =
        column.sorter && typeof column.sorter === 'object' && typeof column.sorter.multiple === 'number'
          ? column.sorter.multiple
          : false;
      if ('sortOrder' in column) states.push({ column, order: column.sortOrder ?? null, priority });
      else if (withDefaults && column.sorter && column.defaultSortOrder) {
        states.push({ column, order: column.defaultSortOrder, priority });
      }
    });
    return states;
  };
  const controlled = collect(false);
  const states = controlled.length ? controlled : collect(true);

  // Bir nechta ustun bo'yicha saralash faqat hammasida `sorter.multiple` bo'lsa; aks holda birinchisi
  let valid = true;
  let multiple: boolean | null = null;
  return states.map((state) => {
    if (!state.order) return state;
    if (multiple === null) {
      const kept = valid ? state : { ...state, order: null };
      if (state.priority === false) valid = false;
      else multiple = true;
      return kept;
    }
    if (!(multiple && state.priority !== false)) valid = false;
    return valid ? state : { ...state, order: null };
  });
}

function sorterInfo<T>(states: SortState<T>[]): SorterResult<T> | SorterResult<T>[] {
  const info = ({ column, order }: SortState<T>): SorterResult<T> => ({
    column: column as ColumnType<T>,
    order,
    field: (column as ColumnType<T>).dataIndex as SorterResult<T>['field'],
    columnKey: column.key,
  });
  const active = states.filter((state) => state.order).map(info);
  const last = states.at(-1);
  if (!active.length && last) {
    return { ...info(last), column: undefined, order: undefined, field: undefined, columnKey: undefined };
  }
  if (active.length <= 1) return active[0] ?? {};
  return active;
}

function sortRows<T>(rows: readonly T[], states: SortState<T>[]): readonly T[] {
  const running = [...states]
    .sort((a, b) => Number(b.priority) - Number(a.priority))
    .filter((state) => state.order && compareOf(state.column.sorter));
  if (!running.length) return rows;
  return [...rows].sort((a, b) => {
    for (const { column, order } of running) {
      const result = compareOf(column.sorter)?.(a, b, order) ?? 0;
      if (result !== 0) return order === 'ascend' ? result : -result;
    }
    return 0;
  });
}

function flattenKeys(filters: ColumnFilterItem[] = []): FilterValue {
  return filters.flatMap((item) => [item.value, ...flattenKeys(item.children)]);
}

/** antd `getMergedColumns`: guruh, keyin uning ustunlari — filtr kalitlari shu ro'yxatdagi o'rindan */
function flatColumns<T>(columns: Columns<T>): Column<T>[] {
  return (columns ?? []).flatMap((column) =>
    'children' in column ? [column, ...flatColumns(column.children ?? [])] : [column],
  );
}

function filterStates<T>(columns: Columns<T>): FilterState<T>[] {
  const flat = flatColumns(columns);
  const collect = (withDefaults: boolean) => {
    const states: FilterState<T>[] = [];
    eachColumn(flat, (group, pos) => {
      const column = group as ColumnType<T>;
      const dropdown = column.filterDropdown !== undefined;
      if (!column.filters && !dropdown && !('onFilter' in column)) return;
      let keys: FilterValue | null | undefined;
      if ('filteredValue' in column) {
        keys = dropdown ? column.filteredValue : (column.filteredValue?.map(String) ?? column.filteredValue);
      } else {
        keys = withDefaults && column.defaultFilteredValue ? column.defaultFilteredValue : undefined;
      }
      states.push({ column, key: columnKey(column, pos), keys });
    });
    return states;
  };
  const controlled = collect(false);
  if (controlled.some((state) => state.keys !== undefined)) return controlled;
  // Boshqarilmaydigan filtrlar: faqat tekis ro'yxatdagi kalitlar (antd ham shunday)
  const keys = flat.map((column, index) => columnKey(column, `${index}`));
  return collect(true).filter((state) => keys.includes(state.key));
}

function filterInfo<T>(states: FilterState<T>[]): Record<string, FilterValue | null> {
  const info: Record<string, FilterValue | null> = {};
  for (const { column, key, keys } of states) {
    if (column.filterDropdown) info[String(key)] = keys || null;
    else if (Array.isArray(keys))
      info[String(key)] = flattenKeys(column.filters).filter((k) => keys.includes(String(k)));
    else info[String(key)] = null;
  }
  return info;
}

function filterRows<T>(rows: readonly T[], states: FilterState<T>[]): readonly T[] {
  return states.reduce((data, { column, keys }) => {
    const { onFilter } = column;
    if (!onFilter || !keys?.length) return data;
    // Filtr qiymati satr bo'lib kelgan bo'lsa ham `filters` dagi asl qiymat (masalan son) beriladi
    const original = new Map<string, FilterValue[number]>();
    for (const value of flattenKeys(column.filters))
      if (!original.has(String(value))) original.set(String(value), value);
    const values = keys.map((key) => original.get(String(key)) ?? key);
    return data.filter((record) => values.some((value) => onFilter(value, record)));
  }, rows);
}

/** Kartalar uchun jadval holati: qatorlar (saralangan, filtrlangan), `onChange` ning `filters` va `sorter` i */
export function cardTableState<T>(columns: Columns<T>, rows: readonly T[]): CardTableState<T> {
  const sorts = sortStates(columns);
  const filters = filterStates(columns);
  return {
    rows: filterRows(sortRows(rows, sorts), filters),
    filters: filterInfo(filters),
    sorter: sorterInfo(sorts),
  };
}
