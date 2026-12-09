import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App as AntApp, ConfigProvider } from 'antd';
import { useState } from 'react';
import {
  createBrowserRouter,
  createMemoryRouter,
  Link,
  Outlet,
  RouterProvider,
  useNavigate,
  type RouteObject,
} from 'react-router';
import { describe, expect, it, vi } from 'vitest';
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

/** Saqlash tugmasi: forma tozalanadi va shu zahoti boshqa sahifaga o'tiladi */
function SavePage({ release }: { release: boolean }) {
  const [value, setValue] = useState('');
  const navigate = useNavigate();
  const { allowLeave } = useUnsavedChangesGuard(value !== '');
  return (
    <>
      <h1>Saqlash</h1>
      <label>
        Nomi
        <input value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      <button
        onClick={() => {
          setValue('');
          if (release) allowLeave();
          void navigate('/other');
        }}
      >
        Saqlash
      </button>
      <button onClick={() => allowLeave()}>Faqat ruxsat</button>
      <Link to="/other">Boshqa bo‘lim</Link>
    </>
  );
}

/** Saqlab, ro'yxatga «orqaga» qaytish; forma tozalanmaydi (README misoli) */
function SaveBackPage() {
  const [value, setValue] = useState('');
  const navigate = useNavigate();
  const { allowLeave } = useUnsavedChangesGuard(value !== '');
  return (
    <>
      <h1>Tahrirlash</h1>
      <label>
        Nomi
        <input value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      <button
        onClick={() => {
          allowLeave();
          void navigate(-1);
        }}
      >
        Saqlab qaytish
      </button>
    </>
  );
}

/** Kutib turgan saqlashi bor forma: «Chiqish» tanlansa — `onLeave` (saqlash bekor qilinadi) */
const leaveSpy = vi.fn();
function LeavePage() {
  const [value, setValue] = useState('');
  useUnsavedChangesGuard(value !== '', { onLeave: leaveSpy });
  return (
    <>
      <h1>Kutilgan saqlash</h1>
      <label>
        Nomi
        <input value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      <Link to="/other">Boshqa bo‘lim</Link>
    </>
  );
}

const routes: RouteObject[] = [
  {
    element: (
      <>
        <UnsavedChangesBlocker />
        <Outlet />
      </>
    ),
    children: [
      { path: '/', element: <FormPage /> },
      { path: '/save', element: <SavePage release /> },
      { path: '/save-old', element: <SavePage release={false} /> },
      { path: '/save-back', element: <SaveBackPage /> },
      { path: '/leave', element: <LeavePage /> },
      { path: '/other', element: <h1>Boshqa</h1> },
    ],
  },
];

function renderRouter(router: ReturnType<typeof createMemoryRouter>) {
  render(
    // jsdom'da animatsiya tugamaydi — oyna yopilishi animatsiyasiz
    <ConfigProvider theme={{ token: { motion: false } }}>
      <AntApp>
        <LeaveConfirmHost />
        <RouterProvider router={router} />
      </AntApp>
    </ConfigProvider>,
  );
  return router;
}

function setup(initialPath = '/') {
  return renderRouter(createMemoryRouter(routes, { initialEntries: [initialPath] }));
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

  it('oyna «Qolish» tugmasida ochiladi — Enter kiritilgan ma’lumotni o‘chirib yubormaydi', async () => {
    const user = userEvent.setup();
    setup();
    await user.type(screen.getByLabelText('Nomi'), 'a');
    await user.click(screen.getByRole('link', { name: 'Boshqa bo‘lim' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Qolish' })).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Forma' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nomi')).toHaveValue('a');

    // «Chiqish» (logout) oynasi ham
    let answer: Promise<boolean> | undefined;
    act(() => {
      answer = confirmLeave();
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Qolish' })).toHaveFocus());
    await user.keyboard('{Enter}');
    await expect(answer).resolves.toBe(false);
  });

  it('«Chiqish» tanlansa — onLeave (kutib turgan saqlash bekor qilinadi); «Qolish» — chaqirilmaydi; logout ham', async () => {
    leaveSpy.mockClear();
    const user = userEvent.setup();
    setup('/leave');
    await user.type(screen.getByLabelText('Nomi'), 'a');

    await user.click(screen.getByRole('link', { name: 'Boshqa bo‘lim' }));
    await user.click(await screen.findByRole('button', { name: 'Qolish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    let answer: Promise<boolean> | undefined;
    act(() => {
      answer = confirmLeave();
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Qolish' }));
    await expect(answer).resolves.toBe(false);
    expect(leaveSpy).not.toHaveBeenCalled();

    // Logout: «Chiqish» — sahifa hali ochiq, lekin kutilgan saqlash endi bekor
    act(() => {
      answer = confirmLeave();
    });
    const logout = await screen.findAllByRole('button', { name: 'Chiqish' });
    fireEvent.click(logout[logout.length - 1]!);
    await expect(answer).resolves.toBe(true);
    expect(leaveSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Boshqa bo'limga o'tish oynasi: «Chiqish» — onLeave o'tishdan oldin
    await user.click(screen.getByRole('link', { name: 'Boshqa bo‘lim' }));
    const leave = await screen.findAllByRole('button', { name: 'Chiqish' });
    await user.click(leave[leave.length - 1]!);
    expect(leaveSpy).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('heading', { name: 'Boshqa' })).toBeInTheDocument();
  });

  describe('saqlab, keyin o‘tish', () => {
    it('allowLeave() → o‘sha bosishda boshqa sahifaga o‘tadi, oyna chiqmaydi', async () => {
      const user = userEvent.setup();
      setup('/save');
      await user.type(screen.getByLabelText('Nomi'), 'Ko‘ylak');
      await user.click(screen.getByRole('button', { name: 'Saqlash' }));
      expect(await screen.findByRole('heading', { name: 'Boshqa' })).toBeInTheDocument();
      expect(screen.queryByText('Saqlanmagan oʻzgarishlar bor')).not.toBeInTheDocument();
      expect(hasUnsavedChanges()).toBe(false);
    });

    it('allowLeave() siz forma tozalansa ham o‘tish to‘xtaydi (tozalanish keyingi chizishda)', async () => {
      const user = userEvent.setup();
      const router = setup('/save-old');
      await user.type(screen.getByLabelText('Nomi'), 'Ko‘ylak');
      await user.click(screen.getByRole('button', { name: 'Saqlash' }));
      expect((await screen.findAllByText('Saqlanmagan oʻzgarishlar bor')).length).toBeGreaterThan(0);
      expect(router.state.location.pathname).toBe('/save-old');
    });

    it('allowLeave() → «orqaga» (navigate(-1)) ham to‘xtatilmaydi — brauzer routerida popstate kech keladi', async () => {
      const user = userEvent.setup();
      // Brauzerda `history.go()` dan keyin popstate bir necha ms o'tib keladi (jsdom'da bundan tezroq)
      const go = window.history.go.bind(window.history);
      const slowGo = vi.spyOn(window.history, 'go').mockImplementation((delta) => {
        window.setTimeout(() => go(delta), 30);
      });
      window.history.replaceState(null, '', '/other');
      const router = renderRouter(createBrowserRouter(routes));
      try {
        await act(() => router.navigate('/save-back'));
        await user.type(screen.getByLabelText('Nomi'), 'Ko‘ylak');

        await user.click(screen.getByRole('button', { name: 'Saqlab qaytish' }));
        expect(await screen.findByRole('heading', { name: 'Boshqa' })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/other');
        expect(screen.queryByText('Saqlanmagan oʻzgarishlar bor')).not.toBeInTheDocument();
        // Forma yopilgach (effekt tozalanishi) ro'yxat bo'shaydi
        await waitFor(() => expect(hasUnsavedChanges()).toBe(false));
      } finally {
        router.dispose();
        slowGo.mockRestore();
      }
    });

    it('allowLeave() dan keyin sahifada qolinsa — himoya qaytadi', async () => {
      const user = userEvent.setup();
      const router = setup('/save');
      await user.type(screen.getByLabelText('Nomi'), 'Ko‘ylak');
      await user.click(screen.getByRole('button', { name: 'Faqat ruxsat' }));
      // Ruxsat payti brauzer ham so'ramaydi (`navigate(-1)` ilovadan chiqib ketishi mumkin)
      const released = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(released);
      expect(released.defaultPrevented).toBe(false);

      await waitFor(() => expect(hasUnsavedChanges()).toBe(true));
      const armed = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(armed);
      expect(armed.defaultPrevented).toBe(true);

      await user.click(screen.getByRole('link', { name: 'Boshqa bo‘lim' }));
      expect((await screen.findAllByText('Saqlanmagan oʻzgarishlar bor')).length).toBeGreaterThan(0);
      expect(router.state.location.pathname).toBe('/save');
    });
  });
});
