import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App as AntApp } from 'antd';
import { useState } from 'react';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { confirmLeave, hasUnsavedChanges } from './leave-guard';
import { LeaveConfirmHost } from './LeaveConfirmHost';
import { UnsavedChangesBlocker } from './UnsavedChangesBlocker';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';

function TextField({ label }: { label: string }) {
  const [value, setValue] = useState('');
  useUnsavedChangesGuard(value !== '');
  return (
    <label>
      {label}
      <input value={value} onChange={(event) => setValue(event.target.value)} />
    </label>
  );
}

function FormPage() {
  const [panel, setPanel] = useState(false);
  return (
    <>
      <h1>Forma</h1>
      <TextField label="Nomi" />
      {/* keyin ochiladigan ikkinchi forma (masalan yon panel) — o'zi toza */}
      {panel ? <TextField label="Izoh" /> : <button onClick={() => setPanel(true)}>Panelni ochish</button>}
      <Link to="/other">Boshqa bo‘lim</Link>
      <Link to="/?tab=ru">Ruscha tab</Link>
    </>
  );
}

function setup() {
  const router = createMemoryRouter(
    [
      {
        element: (
          <>
            <UnsavedChangesBlocker />
            <Outlet />
          </>
        ),
        children: [
          { path: '/', element: <FormPage /> },
          { path: '/other', element: <h1>Boshqa</h1> },
        ],
      },
    ],
    { initialEntries: ['/'] },
  );
  render(
    <AntApp>
      <LeaveConfirmHost />
      <RouterProvider router={router} />
    </AntApp>,
  );
  return router;
}

describe('useUnsavedChangesGuard', () => {
  it("o'zgarish yo'q — o'tish to'xtatilmaydi", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('link', { name: 'Boshqa bo‘lim' }));
    expect(screen.getByRole('heading', { name: 'Boshqa' })).toBeInTheDocument();
  });

  it('saqlanmagan formadan chiqish → ogohlantirish: «Qolish» — joyida, «Chiqish» — o‘tadi', async () => {
    const user = userEvent.setup();
    const router = setup();
    await user.type(screen.getByLabelText('Nomi'), 'Ko‘ylak');
    expect(hasUnsavedChanges()).toBe(true);

    await user.click(screen.getByRole('link', { name: 'Boshqa bo‘lim' }));
    expect((await screen.findAllByText('Saqlanmagan oʻzgarishlar bor')).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Qolish' }));
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByLabelText('Nomi')).toHaveValue('Ko‘ylak');

    await user.click(screen.getByRole('link', { name: 'Boshqa bo‘lim' }));
    const leave = await screen.findAllByRole('button', { name: 'Chiqish' });
    await user.click(leave[leave.length - 1]!);
    expect(await screen.findByRole('heading', { name: 'Boshqa' })).toBeInTheDocument();
    expect(hasUnsavedChanges()).toBe(false);
  });

  it('ikkinchi (toza) forma ochilsa ham birinchisining o‘zgarishi himoyalanadi', async () => {
    const user = userEvent.setup();
    const router = setup();
    await user.type(screen.getByLabelText('Nomi'), 'Ko‘ylak');
    await user.click(screen.getByRole('button', { name: 'Panelni ochish' }));
    expect(screen.getByLabelText('Izoh')).toHaveValue('');

    await user.click(screen.getByRole('link', { name: 'Boshqa bo‘lim' }));
    expect((await screen.findAllByText('Saqlanmagan oʻzgarishlar bor')).length).toBeGreaterThan(0);
    expect(router.state.location.pathname).toBe('/');
  });

  it("shu sahifadagi ?tab= o'zgarishi to'xtatilmaydi", async () => {
    const user = userEvent.setup();
    const router = setup();
    await user.type(screen.getByLabelText('Nomi'), 'a');
    await user.click(screen.getByRole('link', { name: 'Ruscha tab' }));
    expect(router.state.location.search).toBe('?tab=ru');
    expect(screen.queryByText('Saqlanmagan oʻzgarishlar bor')).not.toBeInTheDocument();
  });

  it('sahifani yangilash/yopish → brauzer ogohlantirishi (beforeunload)', async () => {
    const user = userEvent.setup();
    setup();
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    await user.type(screen.getByLabelText('Nomi'), 'a');
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it('confirmLeave (masalan «Chiqish» tugmasi) — o‘sha oyna orqali', async () => {
    setup();
    await expect(confirmLeave()).resolves.toBe(true);

    fireEvent.change(screen.getByLabelText('Nomi'), { target: { value: 'a' } });
    let answer: Promise<boolean> | undefined;
    act(() => {
      answer = confirmLeave();
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Qolish' }));
    await expect(answer).resolves.toBe(false);
  });
});
