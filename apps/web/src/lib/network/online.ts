import { useSyncExternalStore } from 'react';

/**
 * Brauzer «oflayn» deyapti, lekin `/healthz` javob berdi (ba'zi Linux/VPN tarmoqlari, ichki brauzerlar): keyingi
 * `offline` hodisasigacha sayt onlayn hisoblanadi — aks holda havolalar va qidiruv bloklanib qolardi, sahifani
 * yangilash ham yordam bermasdi.
 */
let verifiedOnline = false;
const verifiedListeners = new Set<() => void>();

function setVerifiedOnline(value: boolean) {
  if (verifiedOnline === value) return;
  verifiedOnline = value;
  for (const listener of verifiedListeners) listener();
}

/** Brauzer «onlayn/oflayn» hodisalariga obuna (`useSyncExternalStore` uchun) */
export function subscribeOnline(callback: () => void): () => void {
  // `offline` — tekshirilgan onlayn holat tugaydi (obunachi `isOnline()` ni o'qishidan oldin)
  const onOffline = () => {
    verifiedOnline = false;
    callback();
  };
  window.addEventListener('online', callback);
  window.addEventListener('offline', onOffline);
  verifiedListeners.add(callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', onOffline);
    verifiedListeners.delete(callback);
  };
}

/**
 * `navigator.onLine === false` — tarmoq yo'qligi deyarli aniq (Wi-Fi/mobil internet o'chiq, samolyot rejimi);
 * istisno — `checkConnection()` aksini ko'rsatgan bo'lsa (yuqorida). `true` esa internet borligini kafolatlamaydi —
 * shuning uchun «Qayta urinish» va internet qaytganda — avval `checkConnection()`. Serverda — onlayn.
 */
export function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false || verifiedOnline;
}

/** Internet bormi: server chizishida va gidratsiyada — `true` (farq yo'q), keyin brauzerdagi haqiqiy holat. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, isOnline, () => true);
}

/** Aloqa tekshiruvi uchun so'rov shuncha vaqtda javob bermasa — aloqa yo'q deb hisoblanadi */
export const CONNECTION_CHECK_MS = 5000;

/**
 * Haqiqiy tekshiruv: sayt serverining `/healthz` (API ga bog'liq emas, keshlanmaydi). `navigator.onLine` false
 * bo'lsa ham so'raladi (haqiqatan oflayn bo'lsa — darhol xato): javob kelsa, brauzer xato aytgan — sayt keyingi
 * `offline` hodisasigacha onlayn.
 */
export async function checkConnection(timeoutMs = CONNECTION_CHECK_MS): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let ok: boolean;
  try {
    const response = await fetch('/healthz', { cache: 'no-store', signal: controller.signal });
    ok = response.ok;
  } catch {
    ok = false;
  } finally {
    clearTimeout(timer);
  }
  // Brauzer «oflayn» deb turibdi: javob — tekshirilgan onlayn; javob yo'q — endi haqiqatan oflayn (u holda `offline`
  // hodisasi qayta kelmaydi)
  if (typeof navigator !== 'undefined' && navigator.onLine === false) setVerifiedOnline(ok);
  return ok;
}

/** Testlar uchun: tekshirilgan onlayn holat unutiladi */
export function resetVerifiedOnline(): void {
  setVerifiedOnline(false);
}
