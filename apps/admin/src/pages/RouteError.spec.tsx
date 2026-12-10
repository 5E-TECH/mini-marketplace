import { act, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { chunkUrl, isChunkLoadError, RouteError } from './RouteError';

/** Bo'lim sahifasi yuklanmadi (lazy import xatosi) */
function renderFailingRoute(error: unknown) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        errorElement: <RouteError />,
        HydrateFallback: () => null,
        lazy: () => Promise.reject(error),
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
}

const asset = (name: string) => `${window.location.origin}/assets/${name}`;
const chromeError = (url: string) => new TypeError(`Failed to fetch dynamically imported module: ${url}`);

function stubHead(result: Response | Error) {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('isChunkLoadError / chunkUrl', () => {
  it('brauzerlarning import xatolari va Vite CSS bo‘lagi', () => {
    expect(isChunkLoadError(chromeError(asset('a.js')))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new TypeError(`error loading dynamically imported module: ${asset('a.js')}`))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/Chart-1a2b.css'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
  });

  it('manzil faqat shu saytniki bo‘lsa olinadi', () => {
    expect(chunkUrl(chromeError(asset('a-1.js')))).toBe(asset('a-1.js'));
    expect(chunkUrl(new Error('Unable to preload CSS for /assets/Chart-1a2b.css'))).toBe(asset('Chart-1a2b.css'));
    expect(chunkUrl(chromeError('https://evil.example/assets/a.js'))).toBeNull();
    expect(chunkUrl(new TypeError('Importing a module script failed.'))).toBeNull();
  });
});

describe('RouteError — bo‘lak yuklanmadi', () => {
  it('bo‘lak serverda yo‘q (404) → «Panel yangilandi»', async () => {
    setOnline(true);
    const fetchMock = stubHead(new Response(null, { status: 404 }));
    renderFailingRoute(chromeError(asset('OrdersPage-old.js')));
    // Fayldagi birinchi antd chizilishi (CSS-in-JS) band mashinada 3 s dan oshishi mumkin
    expect(await screen.findByRole('heading', { name: 'Panel yangilandi' }, { timeout: 10_000 })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(asset('OrdersPage-old.js'), expect.objectContaining({ method: 'HEAD' }));
  });

  it('Vite CSS bo‘lagi yo‘q → ham «Panel yangilandi»', async () => {
    setOnline(true);
    stubHead(new Response(null, { status: 404 }));
    renderFailingRoute(new Error('Unable to preload CSS for /assets/Chart-old.css'));
    expect(await screen.findByRole('heading', { name: 'Panel yangilandi' })).toBeInTheDocument();
  });

  it('fayl bor yoki serverga yetib bo‘lmadi → aloqa haqida, «yangi versiya» emas', async () => {
    setOnline(true);
    stubHead(new Response(null, { status: 200 }));
    renderFailingRoute(chromeError(asset('OrdersPage.js')));
    expect(
      await screen.findByText('Aloqa uzilib qolgan boʻlishi mumkin. Sahifani yangilab koʻring.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Panel yangilandi')).not.toBeInTheDocument();
  });

  it('HEAD ham tarmoq xatosi → aloqa haqida', async () => {
    setOnline(true);
    stubHead(new TypeError('Failed to fetch'));
    renderFailingRoute(chromeError(asset('OrdersPage.js')));
    expect(
      await screen.findByText('Aloqa uzilib qolgan boʻlishi mumkin. Sahifani yangilab koʻring.'),
    ).toBeInTheDocument();
  });

  it('manzil yo‘q (Safari) — so‘rov yuborilmaydi, umumiy xabar', async () => {
    setOnline(true);
    const fetchMock = stubHead(new Response(null, { status: 404 }));
    renderFailingRoute(new TypeError('Importing a module script failed.'));
    expect(await screen.findByRole('heading', { name: 'Sahifa yuklanmadi' })).toBeInTheDocument();
    expect(
      screen.getByText('Aloqa uzilgan yoki panel yangilangan boʻlishi mumkin. Sahifani yangilang.'),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('internet yo‘q → «Internet aloqasi yoʻq», yangilash ulanish tiklangach', async () => {
    setOnline(false);
    const fetchMock = stubHead(new Response(null, { status: 404 }));
    renderFailingRoute(chromeError(asset('OrdersPage.js')));
    expect(await screen.findByRole('heading', { name: 'Internet aloqasi yoʻq' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sahifani yangilash' })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();

    setOnline(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByRole('heading', { name: 'Panel yangilandi' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sahifani yangilash' })).toBeEnabled());
  });
});

describe('RouteError — boshqa xatolar', () => {
  it('sahifa ma’lumoti rolga yopiq (API 403) → «Ruxsat yoʻq»', async () => {
    renderFailingRoute(new ApiError(403, { code: 'FORBIDDEN', message: "Bu bo'lim uchun ruxsat yo'q" }));
    expect(await screen.findByRole('heading', { name: 'Ruxsat yoʻq' })).toBeInTheDocument();
  });

  it('boshqa xato → «Sahifada xato yuz berdi»', async () => {
    renderFailingRoute(new Error('Cannot read properties of undefined'));
    expect(await screen.findByRole('heading', { name: 'Sahifada xato yuz berdi' })).toBeInTheDocument();
  });
});
