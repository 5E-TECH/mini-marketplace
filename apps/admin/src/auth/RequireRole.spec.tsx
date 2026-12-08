import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { request, resetApiStateForTests } from '@/api/client';
import { AppProviders } from '@/app/AppProviders';
import { hasUnsavedChanges } from '@/hooks/leave-guard';
import { UnsavedChangesBlocker } from '@/hooks/UnsavedChangesBlocker';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { ADMIN, holdNextRequest, installFakeApi } from '@/test/fake-api';
import { setReducedMotion } from '@/test/viewport';
import { RequireAuth } from './RequireAuth';
import { RequireRole } from './RequireRole';
import { SessionProvider } from './session';

/** Faqat Administrator uchun bo'limdagi forma */
function SettingsForm() {
  const [value, setValue] = useState('');
  useUnsavedChangesGuard(value !== '');
  return (
    <>
      <h1>Sozlamalar</h1>
      <label>
        Matn
        <textarea value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      <Link to="/settings?tab=ru">Ruscha tab</Link>
      <Link to="/settings/log">Amallar tarixi</Link>
    </>
  );
}

function renderSettings() {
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
          { path: '/login', element: <h1>Kirish</h1> },
          {
            element: <RequireAuth />,
            children: [
              {
                element: <RequireRole roles={['ADMIN']} />,
                children: [
                  { path: '/settings', element: <SettingsForm /> },
                  { path: '/settings/log', element: <h1>Amallar tarixi</h1> },
                ],
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: ['/settings'] },
  );
  render(
    <AppProviders>
      <SessionProvider>
        <RouterProvider router={router} />
      </SessionProvider>
    </AppProviders>,
  );
  return router;
}

/** Saqlash 403 qaytardi (boshqa oynada bu admin Menejer qilingan) — sessiya rolni qayta o'qiydi */
async function saveForbidden() {
  const held = holdNextRequest((url) => url.pathname === '/admin/settings');
  const pending = request('/admin/settings', { method: 'PATCH', body: {} }).catch((error: unknown) => error);
  await waitFor(() => expect(held.isHeld()).toBe(true));
  held.respond(
    new Response(JSON.stringify({ statusCode: 403, code: 'FORBIDDEN', message: "Bu bo'lim uchun ruxsat yo'q" }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  await act(async () => {
    await pending;
  });
}

beforeEach(() => {
  resetApiStateForTests();
  // Oyna yopilishi animatsiyasiz (jsdom'da animatsiya tugamaydi)
  setReducedMotion(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('RequireRole — rol ish paytida o‘zgarsa', () => {
  // Uzun integratsion test (fayldagi birinchi — antd sovuq chiziladi): band mashinada 15 s ga sig'masligi mumkin
  it('saqlanmagan matn bor — sahifa ochiq qoladi (ogohlantirish bilan), keyingi o‘tishda «Ruxsat yoʻq»', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: ADMIN });
    const router = renderSettings();
    fireEvent.change(await screen.findByLabelText('Matn'), { target: { value: 'Uzun matn' } });

    api.me = { ...ADMIN, role: 'MANAGER' };
    // Rol 5 s dan oldin o'qilgan bo'lsa 403 qayta so'ramaydi
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    await saveForbidden();

    expect(await screen.findByText('Bu boʻlim siz uchun yopildi')).toBeInTheDocument();
    expect(screen.getByLabelText('Matn')).toHaveValue('Uzun matn');
    expect(screen.queryByRole('heading', { name: 'Ruxsat yoʻq' })).not.toBeInTheDocument();

    // Shu sahifadagi ?tab= o'zgarishi sahifani yopmaydi
    await user.click(screen.getByRole('link', { name: 'Ruscha tab' }));
    expect(router.state.location.search).toBe('?tab=ru');
    expect(screen.getByLabelText('Matn')).toHaveValue('Uzun matn');

    // Boshqa sahifaga: avval saqlanmagan o'zgarish oynasi, «Chiqish» dan keyin — «Ruxsat yoʻq»
    await user.click(screen.getByRole('link', { name: 'Amallar tarixi' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chiqish' }));
    expect(await screen.findByRole('heading', { name: 'Ruxsat yoʻq' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings/log');
    expect(screen.queryByText('Bu boʻlim siz uchun yopildi')).not.toBeInTheDocument();
    expect(hasUnsavedChanges()).toBe(false);
  }, 30_000);

  it('saqlanmagan o‘zgarish yo‘q — darhol «Ruxsat yoʻq»', async () => {
    const api = installFakeApi({ me: ADMIN });
    renderSettings();
    await screen.findByRole('heading', { name: 'Sozlamalar' });

    api.me = { ...ADMIN, role: 'MANAGER' };
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    await saveForbidden();

    expect(await screen.findByRole('heading', { name: 'Ruxsat yoʻq' })).toBeInTheDocument();
    expect(screen.queryByText('Bu boʻlim siz uchun yopildi')).not.toBeInTheDocument();
  });
});
