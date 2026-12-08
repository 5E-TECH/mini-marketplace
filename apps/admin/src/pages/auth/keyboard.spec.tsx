import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { installFakeAuthApi } from '@/test/fake-auth-api';
import { renderApp } from '@/test/render-app';
import { relaxAsyncTimeout } from '@/test/timers';
import { setViewportWidth } from '@/test/viewport';

/**
 * S: «Klaviatura tugmani yopmaydi». Telefon (390×844, sensorli) va klaviatura: ko'rinadigan qism (`visualViewport`)
 * 420 px ga tushadi. Maydon bosilganda tugma klaviatura ostida qolsa — sahifa suriladi.
 */
const viewport = Object.assign(new EventTarget(), { width: 390, height: 844, offsetTop: 0, scale: 1 });
const scrollBy = vi.fn();
const rect = (top: number, height: number) => ({ top, bottom: top + height, height }) as DOMRect;

function layout(fieldTop: number, buttonTop: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('button[type="submit"]')) return rect(buttonTop, 52);
    if (this.matches('input')) return rect(fieldTop, 48);
    return rect(0, 0);
  });
}

function openKeyboard(height: number) {
  act(() => {
    viewport.height = height;
    viewport.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(200);
  });
}

relaxAsyncTimeout();

beforeEach(() => {
  resetApiStateForTests();
  setViewportWidth(390);
  vi.stubGlobal('visualViewport', viewport);
  const matchMedia = window.matchMedia;
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query === '(pointer: coarse)' ? ({ ...matchMedia(query), matches: true } as MediaQueryList) : matchMedia(query),
  );
  vi.stubGlobal('scrollBy', scrollBy);
  scrollBy.mockClear();
  viewport.height = 844;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('telefon: klaviatura tugmani yopmaydi (S)', { timeout: 20_000 }, () => {
  it('parol maydoni bosilsa — «Kirish» tugmasi ko‘rinadigan qismga suriladi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    installFakeAuthApi({ me: null });
    renderApp('/login');
    await user.click(await screen.findByLabelText('Parol'));
    // Maydon 300 px da, tugma 470 px da; klaviatura ochilgach ko'rinadigan qism 420 px
    layout(300, 470);
    openKeyboard(420);
    // 470 + 52 − (420 − 12) = 114
    expect(scrollBy).toHaveBeenCalledWith({ top: 114 });
  });

  it('tugma allaqachon ko‘rinsa — sahifa surilmaydi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    installFakeAuthApi({ me: null });
    renderApp('/login');
    await user.click(await screen.findByLabelText('Login'));
    layout(150, 300);
    openKeyboard(420);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('kompyuterda (sichqoncha) — hech narsa qilinmaydi', async () => {
    vi.mocked(window.matchMedia).mockImplementation(
      (query) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as never,
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    installFakeAuthApi({ me: null });
    renderApp('/login');
    await user.click(await screen.findByLabelText('Parol'));
    layout(300, 470);
    openKeyboard(420);
    expect(scrollBy).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Kirish$/ })).toBeInTheDocument();
  });
});
