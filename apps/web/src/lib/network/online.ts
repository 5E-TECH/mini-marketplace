import { useSyncExternalStore } from 'react';

/** Brauzer «onlayn/oflayn» hodisalariga obuna (`useSyncExternalStore` uchun) */
export function subscribeOnline(callback: () => void): () => void {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

/**
 * `navigator.onLine === false` — tarmoq yo'qligi aniq (Wi-Fi/mobil internet o'chiq, samolyot rejimi).
 * `true` esa internet borligini kafolatlamaydi — shuning uchun «Qayta urinish» oldidan `checkConnection()`.
 * Serverda va noma'lum muhitda — onlayn.
 */
export function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Internet bormi: server chizishida va gidratsiyada — `true` (farq yo'q), keyin brauzerdagi haqiqiy holat. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, isOnline, () => true);
}

/** Aloqa tekshiruvi uchun so'rov shuncha vaqtda javob bermasa — aloqa yo'q deb hisoblanadi */
export const CONNECTION_CHECK_MS = 5000;

/**
 * Haqiqiy tekshiruv: sayt serverining `/healthz` (API ga bog'liq emas, keshlanmaydi). `navigator.onLine` false
 * bo'lsa so'rov yuborilmaydi.
 */
export async function checkConnection(timeoutMs = CONNECTION_CHECK_MS): Promise<boolean> {
  if (!isOnline()) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('/healthz', { cache: 'no-store', signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
