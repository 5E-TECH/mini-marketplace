import { useEffect, useRef } from 'react';

/*
 * Xato bergan so'rovlar ro'yxati. Internet qaytganda (`online`) yoki oflayn bildirishnomadagi «Qayta urinish»
 * bosilganda hammasi qayta yuboriladi: «Yana yuklash», savat narxi, sahifa xatosi (error.tsx) va h.k.
 * Faqat hozir xato holatidagilar ro'yxatda — muvaffaqiyatli sahifa qayta yuklanmaydi, forma tozalanmaydi.
 */
const handlers = new Set<() => void>();

/** Qayta urinish funksiyasini ro'yxatga yozadi; qaytgan funksiya — ro'yxatdan o'chiradi */
export function registerRetry(handler: () => void): () => void {
  const entry = () => handler();
  handlers.add(entry);
  return () => {
    handlers.delete(entry);
  };
}

/** Ro'yxatdagi hamma qayta urinishlar (bittasi yiqilsa ham qolganlari ishlaydi); nechtasi ishga tushdi */
export function retryAll(): number {
  const pending = [...handlers];
  for (const handler of pending) {
    try {
      handler();
    } catch (error) {
      console.error('[retry]', error);
    }
  }
  return pending.length;
}

/** Ro'yxatda nechta qayta urinish bor (testlar va oflayn bildirishnoma uchun) */
export function pendingRetries(): number {
  return handlers.size;
}

/**
 * Komponent xato holatida (`active`) turganda uning qayta urinishi ro'yxatda: internet qaytsa yoki oflayn
 * bildirishnomadagi «Qayta urinish» bosilsa — chaqiriladi. Har doim eng so'nggi `retry` ishlaydi.
 *
 * @example useRetryOnReconnect(load.status === 'error', loadMore);
 */
export function useRetryOnReconnect(active: boolean, retry: () => void): void {
  // Ro'yxatdagi yozuv `active` o'zgarmaguncha bitta; chaqirilganda — eng so'nggi render'dagi `retry`
  const latest = useRef(retry);
  useEffect(() => {
    latest.current = retry;
  });
  useEffect(() => {
    if (!active) return;
    return registerRetry(() => latest.current());
  }, [active]);
}
