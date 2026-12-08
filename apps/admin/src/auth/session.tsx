import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { authApi, type LoginInput } from '@/api/auth';
import { ApiError, apiEvents } from '@/api/client';
import type { Admin } from '@/api/types';
import { postAuthMessage, subscribeAuthMessages } from './broadcast';

/** Sessiya ish paytida yo'qoldi: muddati tugadi (401) yoki boshqa oynada chiqildi */
export type SessionLoss = 'expired' | 'signed-out';

export type SessionState =
  | { status: 'loading' }
  /** Ilova ochilganda API'ga yetib bo'lmadi — kirgan-kirmaganini bilmaymiz */
  | { status: 'unavailable'; error: unknown }
  /** `reason: 'logout'` — shu oynada «Chiqish» bosildi (kirgach dashboard ochiladi) */
  | { status: 'anonymous'; reason?: 'logout' }
  /**
   * `lost` bo'lsa sahifa ochiq qoladi (saqlanmagan ma'lumot ko'rinib turadi), lekin
   * keyingi o'tishda kirish sahifasi ochiladi. Boshqa oynada qayta kirilsa — o'zi tiklanadi.
   */
  | { status: 'authenticated'; admin: Admin; lost: SessionLoss | null };

export interface SessionContextValue {
  state: SessionState;
  login(input: LoginInput): Promise<Admin>;
  /** Shu qurilmadagi sessiyani yopadi; tarmoq xatosida reject qiladi */
  logout(): Promise<void>;
  /** Ilova ochilishidagi tekshiruvni takrorlash (server ishlamay qolganda) */
  retry(): void;
  /** Sessiya hali tirikmi — `/admin/auth/me` (oyna fokusga qaytganda o'zi chaqiriladi) */
  revalidate(options?: { force?: boolean }): Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/** Fokusga qaytganda tekshiruvlar orasidagi eng kam vaqt */
const REVALIDATE_MIN_INTERVAL_MS = 15_000;
/** Server ishlamayotganda qayta urinish oralig'i */
const UNAVAILABLE_RETRY_MS = 15_000;

const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;

const sameAdmin = (a: Admin, b: Admin) =>
  a.id === b.id && a.role === b.role && a.login === b.login && a.fullName === b.fullName;

function markLost(loss: SessionLoss) {
  return (prev: SessionState): SessionState =>
    prev.status === 'authenticated' && !prev.lost ? { ...prev, lost: loss } : prev;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const stateRef = useRef(state);
  const lastCheckRef = useRef(0);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  /** `/admin/auth/me` natijasini holatga aylantiradi (setState chaqiruvchida) */
  const resolve = useCallback(async (signal?: AbortSignal): Promise<SessionState> => {
    try {
      const { admin } = await authApi.me({ ignoreUnauthorized: true, signal });
      lastCheckRef.current = Date.now();
      return { status: 'authenticated', admin, lost: null };
    } catch (error) {
      return isUnauthorized(error) ? { status: 'anonymous' } : { status: 'unavailable', error };
    }
  }, []);

  const revalidate = useCallback(async ({ force = false }: { force?: boolean } = {}) => {
    const current = stateRef.current;
    if (current.status !== 'authenticated' && current.status !== 'anonymous') return;
    if (!force && Date.now() - lastCheckRef.current < REVALIDATE_MIN_INTERVAL_MS) return;
    lastCheckRef.current = Date.now();
    try {
      const { admin } = await authApi.me({ ignoreUnauthorized: true });
      setState((prev) =>
        prev.status === 'authenticated' && !prev.lost && sameAdmin(prev.admin, admin)
          ? prev
          : { status: 'authenticated', admin, lost: null },
      );
    } catch (error) {
      // Tarmoq xatosi sessiya holatini o'zgartirmaydi — aloqa haqidagi xabar alohida chiqadi
      if (isUnauthorized(error)) setState(markLost('expired'));
    }
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const { admin } = await authApi.login(input);
    lastCheckRef.current = Date.now();
    setState({ status: 'authenticated', admin, lost: null });
    postAuthMessage({ type: 'login' });
    return admin;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (error) {
      // 401 — sessiya allaqachon yopilgan, chiqish baribir bajarildi
      if (!isUnauthorized(error)) throw error;
    }
    postAuthMessage({ type: 'logout' });
    setState({ status: 'anonymous', reason: 'logout' });
  }, []);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void resolve().then(setState);
  }, [resolve]);

  // Ilova ochilganda: kirganmi?
  useEffect(() => {
    const controller = new AbortController();
    void resolve(controller.signal).then((next) => {
      if (!controller.signal.aborted) setState(next);
    });
    return () => controller.abort();
  }, [resolve]);

  // Istalgan so'rov 401 qaytarsa — sessiya tugagan
  useEffect(() => apiEvents.unauthorized.subscribe(() => setState(markLost('expired'))), []);

  // Boshqa oynada chiqish/kirish
  useEffect(
    () =>
      subscribeAuthMessages((message) => {
        if (message.type === 'logout') {
          setState(markLost('signed-out'));
        } else if (stateRef.current.status === 'unavailable') {
          void resolve().then(setState);
        } else {
          void revalidate({ force: true });
        }
      }),
    [resolve, revalidate],
  );

  // Oyna fokusga qaytganda sessiyani tekshirish (BroadcastChannel bo'lmasa ham, boshqa qurilmadan chiqilsa ham)
  useEffect(() => {
    const onWake = () => {
      if (document.visibilityState === 'visible') void revalidate();
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [revalidate]);

  // Server ishlamayotganda: vaqti-vaqti bilan va internet qaytganda qayta urinish
  const unavailable = state.status === 'unavailable';
  useEffect(() => {
    if (!unavailable) return;
    const again = () => void resolve().then(setState);
    const timer = window.setInterval(again, UNAVAILABLE_RETRY_MS);
    window.addEventListener('online', again);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', again);
    };
  }, [unavailable, resolve]);

  const value = useMemo<SessionContextValue>(
    () => ({ state, login, logout, retry, revalidate }),
    [state, login, logout, retry, revalidate],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionContextValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession faqat <SessionProvider> ichida ishlaydi');
  return value;
}

/** Kirgan admin. Faqat himoyalangan sahifalarda (RequireAuth ichida) ishlatiladi. */
export function useAdmin(): Admin {
  const { state } = useSession();
  if (state.status !== 'authenticated') throw new Error('useAdmin faqat kirgan admin uchun (RequireAuth ichida)');
  return state.admin;
}
