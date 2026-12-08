import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TableColumnsType } from 'antd';
import { describe, expect, it, vi } from 'vitest';
import { setViewportWidth } from '@/test/viewport';
import { ResponsiveTable, type ResponsiveTableProps } from './ResponsiveTable';

const rows = [
  { id: 1, name: 'Ko‘ylak' },
  { id: 2, name: 'Shim' },
];
const columns = [{ title: 'Nomi', dataIndex: 'name' }];

/** Kartalar ro'yxati (sahifalagich ham `list` — u hisobga olinmaydi) */
const cardTexts = () => [...document.querySelectorAll('.adm-cards > li')].map((card) => card.textContent);

const many = Array.from({ length: 25 }, (_, index) => ({ id: index + 1, name: `Mahsulot ${index + 1}` }));
const card = (row: { name: string }) => <span>{row.name}</span>;
const nextPage = () => screen.getByRole('button', { name: 'Next Page' });

describe('ResponsiveTable', () => {
  it('desktopda — jadval (gorizontal suriladi)', () => {
    render(<ResponsiveTable rowKey="id" columns={columns} dataSource={rows} renderCard={(row) => row.name} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('Shim')).toBeInTheDocument();
  });

  it('telefonda — kartalar', () => {
    setViewportWidth(390);
    render(
      <ResponsiveTable
        rowKey="id"
        columns={columns}
        dataSource={rows}
        renderCard={(row) => <span>Karta: {row.name}</span>}
      />,
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(cardTexts()).toEqual(['Karta: Ko‘ylak', 'Karta: Shim']);
  });

  it('telefonda renderCard bo‘lmasa — jadval qoladi', () => {
    setViewportWidth(390);
    render(<ResponsiveTable rowKey="id" columns={columns} dataSource={rows} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  describe('telefonda kartalar — sahifalash jadvaldagidek', () => {
    it('pagination berilmasa — 10 tadan (antd jadvali kabi), keyingi sahifa', async () => {
      setViewportWidth(390);
      render(<ResponsiveTable rowKey="id" columns={columns} dataSource={many} renderCard={card} />);
      expect(cardTexts()).toHaveLength(10);
      expect(cardTexts()[0]).toBe('Mahsulot 1');

      await userEvent.click(nextPage());
      expect(cardTexts()).toHaveLength(10);
      expect(cardTexts()[0]).toBe('Mahsulot 11');
    });

    it('klient sahifalashi (pageSize, total yo‘q) — kartalar bo‘linadi', async () => {
      setViewportWidth(390);
      render(
        <ResponsiveTable
          rowKey="id"
          columns={columns}
          dataSource={many}
          renderCard={card}
          pagination={{ pageSize: 20 }}
        />,
      );
      expect(cardTexts()).toHaveLength(20);
      await userEvent.click(nextPage());
      expect(cardTexts()).toEqual(['Mahsulot 21', 'Mahsulot 22', 'Mahsulot 23', 'Mahsulot 24', 'Mahsulot 25']);
    });

    it('pagination={false} — hammasi, sahifalagichsiz', () => {
      setViewportWidth(390);
      render(<ResponsiveTable rowKey="id" columns={columns} dataSource={many} renderCard={card} pagination={false} />);
      expect(cardTexts()).toHaveLength(25);
      expect(document.querySelector('.ant-pagination')).toBeNull();
    });

    it('server sahifalashi antd usulida (Table onChange) — onChange chaqiriladi', async () => {
      setViewportWidth(390);
      const onChange = vi.fn();
      const onPage = vi.fn();
      render(
        <ResponsiveTable
          rowKey="id"
          columns={columns}
          dataSource={many.slice(0, 10)}
          renderCard={card}
          pagination={{ current: 1, pageSize: 10, total: 25, onChange: onPage }}
          onChange={onChange}
        />,
      );
      expect(cardTexts()).toHaveLength(10);

      await userEvent.click(nextPage());
      expect(onPage).toHaveBeenCalledWith(2, 10);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0]?.[0]).toMatchObject({ current: 2, pageSize: 10, total: 25 });
      expect(onChange.mock.calls[0]?.[3]).toMatchObject({ action: 'paginate' });
    });

    it('bo‘sh ro‘yxat — locale.emptyText', () => {
      setViewportWidth(390);
      render(
        <ResponsiveTable
          rowKey="id"
          columns={columns}
          dataSource={[]}
          renderCard={card}
          locale={{ emptyText: 'Mahsulot topilmadi' }}
        />,
      );
      expect(screen.getByText('Mahsulot topilmadi')).toBeInTheDocument();
      expect(document.querySelector('.ant-pagination')).toBeNull();
    });
  });
  describe('telefonda kartalar — saralash va filtr jadvaldagidek', () => {
    interface Item {
      id: number;
      name: string;
      status: 'A' | 'B';
    }
    // Toq id — «A», juft — «B»
    const items: Item[] = Array.from({ length: 25 }, (_, index) => ({
      id: index + 1,
      name: `Mahsulot ${String(index + 1).padStart(2, '0')}`,
      status: index % 2 ? 'B' : 'A',
    }));
    const STATUS_FILTERS = [
      { text: 'A', value: 'A' },
      { text: 'B', value: 'B' },
    ];
    const tableTexts = () =>
      [...document.querySelectorAll('.ant-table-tbody > tr.ant-table-row')].map(
        (row) => row.querySelector('td')?.textContent,
      );

    /** Bir xil props bilan avval desktop (jadval), keyin telefon (kartalar): qatorlar va `onChange` argumentlari */
    async function inBothModes(props: Omit<ResponsiveTableProps<Item>, 'onChange'>) {
      const run = async (width: number, texts: () => (string | null | undefined)[]) => {
        setViewportWidth(width);
        const onChange = vi.fn();
        const view = render(
          <ResponsiveTable<Item> rowKey="id" renderCard={(row) => row.name} {...props} onChange={onChange} />,
        );
        const firstPage = texts();
        await userEvent.click(nextPage());
        const secondPage = texts();
        view.unmount();
        return { firstPage, secondPage, args: onChange.mock.calls[0] };
      };
      return { table: await run(1440, tableTexts), cards: await run(390, cardTexts) };
    }

    it('server usuli: boshqariladigan sortOrder/filteredValue onChange ga jadvaldagidek boradi', async () => {
      const columns: TableColumnsType<Item> = [
        { title: 'Nomi', dataIndex: 'name', key: 'name', sorter: true, sortOrder: 'descend' },
        { title: 'Holat', dataIndex: 'status', key: 'status', filters: STATUS_FILTERS, filteredValue: ['A'] },
      ];
      const { table, cards } = await inBothModes({
        columns,
        dataSource: items.slice(0, 10),
        pagination: { current: 1, pageSize: 10, total: 25 },
      });

      expect(table.args?.[1]).toEqual({ status: ['A'] });
      expect(cards.args?.[1]).toEqual(table.args?.[1]);
      const sorted = { order: 'descend', field: 'name', columnKey: 'name' };
      expect(table.args?.[2]).toMatchObject(sorted);
      expect(cards.args?.[2]).toMatchObject({ ...sorted, column: expect.objectContaining({ title: 'Nomi' }) });
      expect(cards.args?.[0]).toEqual(table.args?.[0]);
      expect(cards.args?.[3]).toMatchObject({ action: 'paginate' });
    });

    it('klient usuli: sorter va onFilter (default…) — kartalar jadval qatorlarini shu tartibda ko‘rsatadi', async () => {
      const columns: TableColumnsType<Item> = [
        {
          title: 'Nomi',
          dataIndex: 'name',
          sorter: (a, b) => a.name.localeCompare(b.name),
          defaultSortOrder: 'descend',
        },
        {
          title: 'Holat',
          dataIndex: 'status',
          filters: STATUS_FILTERS,
          defaultFilteredValue: ['A'],
          onFilter: (value, row) => row.status === value,
        },
      ];
      const { table, cards } = await inBothModes({ columns, dataSource: items });

      expect(table.firstPage.slice(0, 3)).toEqual(['Mahsulot 25', 'Mahsulot 23', 'Mahsulot 21']);
      expect(cards.firstPage).toEqual(table.firstPage);
      // 13 ta «A»: ikkinchi sahifada 3 ta
      expect(table.secondPage).toEqual(['Mahsulot 05', 'Mahsulot 03', 'Mahsulot 01']);
      expect(cards.secondPage).toEqual(table.secondPage);
      expect(cards.args?.[1]).toEqual(table.args?.[1]);
      expect(cards.args?.[2]).toMatchObject({ order: 'descend', field: 'name' });
      expect(cards.args?.[3]?.currentDataSource.map((row: Item) => row.id)).toEqual(
        table.args?.[3]?.currentDataSource.map((row: Item) => row.id),
      );
    });

    it('guruhlangan sarlavha va kalitsiz filtr ustunlari — onChange `filters` kalitlari jadvaldagidek', async () => {
      const columns: TableColumnsType<Item> = [
        {
          title: 'Guruh',
          children: [
            {
              title: 'Holat',
              filters: STATUS_FILTERS,
              filteredValue: ['A'],
              onFilter: (value, row) => row.status === value,
              render: (_, row) => row.status,
            },
            { title: 'Nomi', dataIndex: 'name' },
          ],
        },
        {
          title: 'Raqam',
          filters: [
            { text: '1–10', value: 'low' },
            { text: '11+', value: 'high' },
          ],
          filteredValue: ['low', 'high'],
          onFilter: (value, row) => (value === 'low' ? row.id <= 10 : row.id > 10),
          render: (_, row) => row.id,
        },
      ];
      const { table, cards } = await inBothModes({ columns, dataSource: items });
      expect(Object.keys(table.args?.[1] ?? {}).length).toBeGreaterThan(1);
      expect(cards.args?.[1]).toEqual(table.args?.[1]);
      expect(cards.args?.[3]?.currentDataSource.map((row: Item) => row.id)).toEqual(
        table.args?.[3]?.currentDataSource.map((row: Item) => row.id),
      );
    });

    it('bir nechta ustun bo‘yicha (sorter.multiple) — jadval tartibi', async () => {
      // Ustunlar tartibi ustuvorlikka teskari: avval «Holat» (multiple 2), keyin «Nomi» bo'yicha saralanadi
      const columns: TableColumnsType<Item> = [
        {
          title: 'Nomi',
          dataIndex: 'name',
          sorter: { compare: (a, b) => a.name.localeCompare(b.name), multiple: 1 },
          defaultSortOrder: 'ascend',
        },
        {
          title: 'Holat',
          dataIndex: 'status',
          sorter: { compare: (a, b) => a.status.localeCompare(b.status), multiple: 2 },
          defaultSortOrder: 'descend',
        },
      ];
      const { table, cards } = await inBothModes({ columns, dataSource: items });
      expect(table.firstPage.slice(0, 2)).toEqual(['Mahsulot 02', 'Mahsulot 04']);
      expect(cards.firstPage).toEqual(table.firstPage);
      expect(cards.args?.[3]?.currentDataSource.map((row: Item) => row.id)).toEqual(
        table.args?.[3]?.currentDataSource.map((row: Item) => row.id),
      );
      expect(cards.args?.[2]).toHaveLength(2);
    });
  });
});
