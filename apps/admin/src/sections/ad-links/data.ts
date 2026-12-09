import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchAdLinks,
  previewAdLink,
  type AdLinkInput,
  type AdLinkList,
  type AdLinkPeriod,
  type AdLinkPreview,
  type Readiness,
} from '@/api/ad-links';
import { errorMessage, isAbortError } from '@/api/client';
import { normalizeCampaign } from '@/sections/products/form/ad-link';

/** Oyna qaytganda natijalar shundan eski bo'lsa qayta so'raladi (bosish va buyurtmalar boshqa joyda o'zgaradi) */
const LIST_STALE_MS = 30_000;
/** `focus` va `visibilitychange` birga keladi — bitta so'rov */
const REFOCUS_GAP_MS = 1_000;

/** Oyna (yoki tab) qaytganda chaqiriladi */
function useOnReturn(callback: () => void) {
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });
  useEffect(() => {
    let last = 0;
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - last < REFOCUS_GAP_MS) return;
      last = now;
      latest.current();
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, []);
}

interface ReadinessState {
  /** Qaysi so'rovning javobi: `<sahifa>#<tick>` */
  request: string | null;
  key: string | null;
  data: AdLinkPreview | null;
  error: string | null;
}

/**
 * «Reklamaga tayyorlik» — `POST /admin/ad-links/preview` (saqlamaydi). Tekshiruv faqat sahifaga bog'liq, shuning uchun
 * so'rov sahifa tanlanganda (yoki almashganda) ketadi, kampaniya nomi yozilganda emas. Oyna qaytganda qayta tekshiriladi:
 * admin boshqa tabda mahsulotni yashirsa yoki Pixel'ni o'chirsa — shu yerda darhol ko'rinadi (TC8, TC9).
 */
export function useReadiness(input: AdLinkInput | null) {
  const key = input ? JSON.stringify([input.target, input.locale ?? 'uz']) : null;
  const inputRef = useRef(input);
  useEffect(() => {
    inputRef.current = input;
  });
  const [state, setState] = useState<ReadinessState>({ request: null, key: null, data: null, error: null });
  const [tick, setTick] = useState(0);
  // Sahifa almashsa — yangi so'rov: avvalgi sahifaga qaytilganda eski javob «hozirgi» bo'lib ko'rinmaydi
  const [seenKey, setSeenKey] = useState(key);
  if (seenKey !== key) {
    setSeenKey(key);
    setTick((value) => value + 1);
  }
  const request = key === null ? null : `${key}#${tick}`;

  useEffect(() => {
    const current = inputRef.current;
    if (request === null || key === null || !current) return;
    const controller = new AbortController();
    // Kampaniya hali yozilmagan bo'lsa ham tekshiruv chiqadi (u natijaga ta'sir qilmaydi)
    const body = { ...current, campaign: normalizeCampaign(current.campaign) || 'tekshiruv' };
    previewAdLink(body, controller.signal).then(
      (data) => setState({ request, key, data, error: null }),
      (reason: unknown) => {
        if (isAbortError(reason)) return;
        setState((previous) => ({
          request,
          key,
          data: previous.key === key ? previous.data : null,
          error: errorMessage(reason),
        }));
      },
    );
    return () => controller.abort();
  }, [request, key]);

  const retry = useCallback(() => setTick((value) => value + 1), []);
  useOnReturn(() => {
    if (key) retry();
  });

  /** Saqlash javobidagi tekshiruv (yangiroq); bu sahifaning tekshiruvi hali bo'lmasa (xato) — qayta so'raladi */
  const hasData = state.key === key && state.data !== null;
  const update = useCallback(
    (readiness: Readiness) => {
      if (!hasData) {
        retry();
        return;
      }
      setState((previous) =>
        previous.key === key && previous.data
          ? { ...previous, error: null, data: { ...previous.data, readiness } }
          : previous,
      );
    },
    [key, hasData, retry],
  );

  // Boshqa sahifaning tekshiruvi ko'rsatilmaydi; o'sha sahifaniki qayta tekshirilayotganda — xira
  const own = state.key === key && key !== null;
  return {
    data: own ? state.data : null,
    error: own && state.request === request ? state.error : null,
    loading: request !== null && state.request !== request,
    retry,
    update,
  };
}

interface ListState {
  request: string | null;
  period: AdLinkPeriod | null;
  data: AdLinkList | null;
  error: unknown;
  loadedAt: number;
}

/**
 * «Havolalar va natijalar» (`GET /admin/ad-links?period=`). Davr almashganda oldingi jadval (xira) turadi.
 * Oyna qaytganda natijalar 30 s dan eski bo'lsa yangilanadi.
 */
export function useAdLinks(period: AdLinkPeriod) {
  const [state, setState] = useState<ListState>({ request: null, period: null, data: null, error: null, loadedAt: 0 });
  const [tick, setTick] = useState(0);
  const request = `${period}#${tick}`;

  useEffect(() => {
    const controller = new AbortController();
    fetchAdLinks(period, controller.signal).then(
      (data) => setState({ request, period, data, error: null, loadedAt: Date.now() }),
      (reason: unknown) => {
        if (isAbortError(reason)) return;
        setState((previous) => ({ ...previous, request, error: reason }));
      },
    );
    return () => controller.abort();
  }, [period, request]);

  const refetch = useCallback(() => setTick((value) => value + 1), []);
  useOnReturn(() => {
    if (Date.now() - state.loadedAt > LIST_STALE_MS) refetch();
  });

  return {
    data: state.data,
    /** Ko'rinayotgan jadval boshqa davrniki (yangisi yuklanmoqda) */
    stale: state.data !== null && state.period !== period,
    loading: state.request !== request,
    error: state.request === request ? state.error : null,
    refetch,
  };
}
