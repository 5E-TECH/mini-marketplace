import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import { matchesQuery, resetViewport } from './test/viewport';

// findBy*/waitFor: band mashinada sovuq ochilish (lazy sahifa) 1 s dan oshishi mumkin
configure({ asyncUtilTimeout: 3000 });

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    get matches() {
      return matchesQuery(query);
    },
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }),
});

if (!('ResizeObserver' in window)) {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.defineProperty(window, 'ResizeObserver', { writable: true, value: ResizeObserverStub });
}

// jsdom'da yo'q (ScrollRestoration, forma xatosiga surish chaqiradi) — konsolni «Not implemented» bilan to'ldirmasin
Object.defineProperty(window, 'scrollTo', { writable: true, value: () => {} });
Object.defineProperty(window, 'scroll', { writable: true, value: () => {} });
Object.defineProperty(Element.prototype, 'scroll', { writable: true, value: () => {} });

// Matn muharriri (ADM-06, ProseMirror): kursorni ko'rinadigan joyga surishda matn bo'lagi o'lchamini so'raydi — jsdom'da yo'q
if (!('getClientRects' in Range.prototype)) {
  Object.assign(Range.prototype, { getClientRects: () => [], getBoundingClientRect: () => new DOMRect() });
}

afterEach(() => {
  cleanup();
  resetViewport();
  localStorage.clear();
  sessionStorage.clear();
});
