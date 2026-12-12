import { useSyncExternalStore } from 'react';
import { errorMessage, isAbortError } from '@/api/client';
import { templatesApi, type Template, type TemplateSummary } from '../editor-api';

/*
 * Shablonlar ro'yxati — sahifadagi hamma muharrir uchun bitta (o'zbekcha va ruscha muharrir, shablon oynasidagi
 * muharrir). Shablon o'zgarsa yoki o'chsa, ochiq muharrirlar ham bilib oladi (umumiy blok ko'rinishi yangilanadi).
 */

export interface TemplatesState {
  items: TemplateSummary[] | null;
  loading: boolean;
  error: string | null;
}

export type TemplateEvent =
  { type: 'saved'; template: Template } | { type: 'removed'; id: number; content: 'keep' | 'remove' };

let state: TemplatesState = { items: null, loading: false, error: null };
const listeners = new Set<() => void>();
const eventListeners = new Set<(event: TemplateEvent) => void>();
let controller: AbortController | null = null;

function set(next: Partial<TemplatesState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export const templatesStore = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /**
   * Ro'yxat sahifa ochilganda bir marta o'qiladi; umumiy blokning «N ta mahsulotda» soni esa mahsulot saqlanganda
   * serverda o'zgaradi — shuning uchun ro'yxat yuklangan bo'lsa, qayta o'qiladi (yuklanmagan bo'lsa — kerak emas:
   * birinchi ochilganda baribir yangisi keladi). Mahsulot saqlangach va «Shablonlar» oynasi ochilganda chaqiriladi.
   */
  refresh() {
    if (state.items !== null || state.loading) templatesStore.load(true);
  },
  /** Yuklanmagan bo'lsa (yoki `force`) — serverdan */
  load(force = false) {
    if (!force && (state.loading || state.items)) return;
    controller?.abort();
    const current = new AbortController();
    controller = current;
    set({ loading: true, error: null });
    templatesApi
      .list(current.signal)
      .then(({ items }) => set({ items, loading: false }))
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        set({ loading: false, error: errorMessage(error) });
      });
  },
  onEvent(listener: (event: TemplateEvent) => void) {
    eventListeners.add(listener);
    return () => {
      eventListeners.delete(listener);
    };
  },
  emit(event: TemplateEvent) {
    for (const listener of eventListeners) listener(event);
    templatesStore.load(true);
  },
  /** Testlar uchun */
  reset() {
    controller?.abort();
    controller = null;
    state = { items: null, loading: false, error: null };
  },
};

/** Mahsulot saqlangach — umumiy bloklar soni («N ta mahsulotda») yangilansin (ro'yxat yuklangan bo'lsa) */
export const refreshTemplates = () => templatesStore.refresh();

export function useTemplates(): TemplatesState {
  return useSyncExternalStore(templatesStore.subscribe, templatesStore.get);
}
