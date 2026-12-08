import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setViewportWidth } from '@/test/viewport';
import { ResponsiveTable } from './ResponsiveTable';

const rows = [
  { id: 1, name: 'Ko‘ylak' },
  { id: 2, name: 'Shim' },
];
const columns = [{ title: 'Nomi', dataIndex: 'name' }];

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
    const cards = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(cards.map((card) => card.textContent)).toEqual(['Karta: Ko‘ylak', 'Karta: Shim']);
  });

  it('telefonda renderCard bo‘lmasa — jadval qoladi', () => {
    setViewportWidth(390);
    render(<ResponsiveTable rowKey="id" columns={columns} dataSource={rows} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});
