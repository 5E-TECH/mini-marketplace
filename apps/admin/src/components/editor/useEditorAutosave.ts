import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { errorMessage, isAbortError, isUnavailable } from '@/api/client';
import type { EditorSaveStatus } from './types';

/*
 * Muharrir matnini avtosaqlash (sahifalar, shablonlar kabi alohida matnlar uchun; mahsulot formasi — ADM-05 o'z
 * `useAutosave` i bilan butun formani saqlaydi va holatini `RichEditor status` ga beradi).
 *
 *   - har o'zgarish darhol shu qurilmaga (localStorage) yoziladi — sahifa yopilsa ham yo'qolmaydi;
 *   - yozish to'xtagach serverga yuboriladi (`save`);
 *   - internet yo'q yoki server javob bermasa — «qurilmada saqlandi», aloqa tiklanganda (`online`) o'zi qayta
 *     yuboradi (C: «saqlash paytida internet uzildi → matn qurilmada, keyin yuboriladi»);
 *   - sahifa qayta ochilganda qurilmadagi nusxa serverdagidan yangi bo'lsa — `backup` (tiklashni taklif qilish uchun).
 */

const LOCAL_DELAY_MS = 300;
const SERVER_DELAY_MS = 2_000;
const RETRY_MS = 15_000;

export interface EditorBackup<T> {
  value: T;
  savedAt: string;
}

export interface EditorAutosaveOptions<T> {
  /** Qurilmadagi nusxa kaliti, masalan `nafis:page:12:uz` (admin id bilan — bir kompyuterda ikki admin) */
  storageKey: string;
  value: T;
  /** Saqlanmagan o'zgarish bor — faqat shunda yoziladi */
  dirty: boolean;
  /** Serverga saqlash; javob — saqlangan vaqt (ISO) yoki hech narsa */
  save(value: T, signal: AbortSignal): Promise<string | void>;
  enabled?: boolean;
}

function readBackup<T>(key: string): EditorBackup<T> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EditorBackup<T>;
    return parsed && typeof parsed.savedAt === 'string' && 'value' in parsed ? parsed : null;
  } catch {
    return null;
  }
}

function writeBackup<T>(key: string, backup: EditorBackup<T>): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(backup));
    return true;
  } catch {
    return false;
  }
}

function removeBackup(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Brauzer xotirasi yopiq — nusxa ham yo'q
  }
}

export function useEditorAutosave<T>({ storageKey, value, dirty, save, enabled = true }: EditorAutosaveOptions<T>) {
  const [status, setStatus] = useState<EditorSaveStatus>({ kind: 'idle' });
  /** Ochilgandagi qurilmadagi nusxa (oldingi safar yuborilmay qolgan) */
  const [backup, setBackup] = useState<EditorBackup<T> | null>(() => readBackup<T>(storageKey));
  const latest = useRef({ value, save, storageKey, dirty: dirty && enabled });
  useLayoutEffect(() => {
    latest.current = { value, save, storageKey, dirty: dirty && enabled };
  });
  const serialized = dirty && enabled ? JSON.stringify(value) : null;
  /** Serverga yuborilgan oxirgi matn */
  const sent = useRef<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  const localSavedAt = useRef<string | null>(null);

  const writeLocal = useCallback(() => {
    const current = latest.current;
    if (!current.dirty) return null;
    const savedAt = new Date().toISOString();
    if (!writeBackup(current.storageKey, { value: current.value, savedAt })) return null;
    localSavedAt.current = savedAt;
    return savedAt;
  }, []);

  const send = useCallback(async () => {
    const current = latest.current;
    if (!current.dirty) return;
    const text = JSON.stringify(current.value);
    if (text === sent.current) return;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    if (!navigator.onLine) {
      setStatus({ kind: 'offline', at: localSavedAt.current ?? writeLocal() ?? new Date().toISOString() });
      return;
    }
    setStatus({ kind: 'saving' });
    try {
      const at = await current.save(current.value, controller.signal);
      if (controller.signal.aborted) return;
      sent.current = text;
      // Yuborilgan nusxa eskirdi; shu orada yangi o'zgarish bo'lmagan bo'lsa — qurilmadagisi ham kerak emas
      if (JSON.stringify(latest.current.value) === text) removeBackup(current.storageKey);
      setStatus({ kind: 'saved', at: at || new Date().toISOString(), where: 'server' });
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) return;
      if (isUnavailable(error) || !navigator.onLine) {
        setStatus({ kind: 'offline', at: localSavedAt.current ?? writeLocal() ?? new Date().toISOString() });
      } else {
        setStatus({ kind: 'failed', message: `Saqlanmadi: ${errorMessage(error)}` });
      }
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, [writeLocal]);

  // Har o'zgarish: avval qurilmaga, keyin serverga
  useEffect(() => {
    if (serialized === null || serialized === sent.current) return;
    const local = window.setTimeout(writeLocal, LOCAL_DELAY_MS);
    const server = window.setTimeout(() => void send(), SERVER_DELAY_MS);
    return () => {
      window.clearTimeout(local);
      window.clearTimeout(server);
    };
  }, [serialized, send, writeLocal]);

  // Aloqa tiklandi — qurilmada qolgani yuboriladi; aloqa bo'lmasa — vaqti-vaqti bilan qayta urinish
  useEffect(() => {
    if (status.kind !== 'offline') return;
    const retry = () => void send();
    window.addEventListener('online', retry);
    const interval = window.setInterval(() => {
      if (navigator.onLine) retry();
    }, RETRY_MS);
    return () => {
      window.removeEventListener('online', retry);
      window.clearInterval(interval);
    };
  }, [status.kind, send]);

  // Sahifa yopilmoqda — oxirgi holat qurilmaga
  useEffect(() => {
    const onHide = () => {
      if (latest.current.dirty && JSON.stringify(latest.current.value) !== sent.current) writeLocal();
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      onHide();
      inFlight.current?.abort();
    };
  }, [writeLocal]);

  return {
    status,
    backup,
    /** Darhol yuborish (masalan, «Saqlash» tugmasidan oldin) */
    flush: send,
    /** Qurilmadagi nusxani tashlab yuborish (admin «tiklamaslik» ni tanladi yoki forma saqlandi) */
    discardBackup: useCallback(() => {
      removeBackup(latest.current.storageKey);
      setBackup(null);
    }, []),
    /** Tiklash taklifi ko'rsatildi va qabul qilindi */
    takeBackup: useCallback(() => {
      setBackup(null);
    }, []),
  };
}
