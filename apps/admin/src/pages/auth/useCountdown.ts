import { useCallback, useEffect, useState } from 'react';

interface Clock {
  until: number;
  now: number;
}

/**
 * Teskari sanoq (blok, «Qayta yuborish»). `start(45)` — 45 soniyadan boshlaydi, `seconds` — qolgan butun soniyalar
 * (0 — tugagan yoki boshlanmagan). Vaqt `Date.now()` bo'yicha: fon oynada taymer sekinlashsa ham to'g'ri qoladi.
 * Sahifa soniya almashganda bir marta yangilanadi.
 */
export function useCountdown(initialSeconds = 0) {
  // `initialSeconds` — faqat birinchi chizishda (masalan, sahifa qayta yuklanganda qolgan vaqt)
  const [clock, setClock] = useState<Clock | null>(() => {
    if (initialSeconds <= 0) return null;
    const now = Date.now();
    return { until: now + initialSeconds * 1000, now };
  });

  useEffect(() => {
    if (!clock || clock.now >= clock.until) return;
    // Keyingi butun soniyagacha (aks holda 1 s)
    const delay = (clock.until - Date.now()) % 1000 || 1000;
    const timer = window.setTimeout(() => setClock((prev) => prev && { ...prev, now: Date.now() }), delay);
    return () => window.clearTimeout(timer);
  }, [clock]);

  const start = useCallback((seconds: number) => {
    const now = Date.now();
    setClock({ until: now + Math.max(0, seconds) * 1000, now });
  }, []);
  const stop = useCallback(() => setClock(null), []);

  const seconds = clock ? Math.max(0, Math.ceil((clock.until - clock.now) / 1000)) : 0;
  return { seconds, start, stop };
}

/** 45 → «0:45», 899 → «14:59» */
export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
}
