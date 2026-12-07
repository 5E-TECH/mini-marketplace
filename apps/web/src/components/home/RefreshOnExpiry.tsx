'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { EXPIRY_REFRESH_DELAYS } from '@/lib/sale';

/** Bir kundan uzoq taymer qo'yilmaydi (setTimeout chegarasi) — undan keyingisini sahifa yana ko'ringanda tekshiradi */
const MAX_DELAY_MS = 24 * 60 * 60 * 1000;

/**
 * Oxirgi `router.refresh()` vaqti (butun sahifa uchun bitta). U vaqtgacha tugagan muddatlar yangi sahifada
 * hisobga olingan: bir xil muddatni kutayotgan bloklar (aksiya tugashi = mahsulotlar chegirmasi tugashi)
 * sahifani bir marta yangilaydi, uch marta emas. Telefon soati server soatidan oldinda bo'lsa ham yangilanish
 * aylanib qolmaydi: o'sha qadam uchun ikkinchi marta yangilanmaydi.
 */
let lastRefreshAt = Number.NEGATIVE_INFINITY;

/** Faqat testlar uchun: modul holatini tozalaydi (testlar bitta modulni bo'lishadi) */
export function resetRefreshOnExpiry() {
  lastRefreshAt = Number.NEGATIVE_INFINITY;
}

/** Vaqti kelgan, hali yangilanmagan qadam bo'lsa — sahifani yangilaydi */
function refreshIfDue(steps: readonly number[], refresh: () => void) {
  const now = Date.now();
  // Soat orqaga surilgan — eski yozuv endi ishonchli emas
  if (lastRefreshAt > now) lastRefreshAt = Number.NEGATIVE_INFINITY;
  if (!steps.some((step) => step <= now && step > lastRefreshAt)) return;
  lastRefreshAt = now;
  refresh();
}

/**
 * Aksiya yoki chegirma muddati (`at`, epoch ms) tugagach blokni serverdan yangilaydi: +1 s va +35 s da
 * `router.refresh()`. Sahifalar `no-store` va server muddati o'tganini ko'rsatmaydi — blok yo'qoladi,
 * narx oddiy holiga qaytadi.
 *
 * `renderedAt` — server blokni chizgan vaqt: undan oldingi qadamlar chizilgan sahifada hisobga olingan.
 * Undan keyingi, lekin o'tib ketgan qadam (Orqaga qaytilganda eski sahifa keshdan chiqdi; telefon uxlab, tab
 * muzlab taymer kechikdi) — darhol yangilanadi: o'rnatilganda, sahifa yana ko'ringanda (`visibilitychange`)
 * va brauzer keshidan qaytganda (`pageshow`).
 */
export function RefreshOnExpiry({ at, renderedAt }: { at: number | null; renderedAt: number }) {
  const router = useRouter();

  useEffect(() => {
    if (at === null) return;
    const steps = EXPIRY_REFRESH_DELAYS.map((delay) => at + delay).filter((step) => step > renderedAt);
    if (!steps.length) return;

    const check = () => refreshIfDue(steps, () => router.refresh());
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };

    check();
    const now = Date.now();
    const timers = steps
      .map((step) => step - now)
      .filter((delay) => delay > 0 && delay <= MAX_DELAY_MS)
      .map((delay) => window.setTimeout(check, delay));
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
  }, [at, renderedAt, router]);

  return null;
}
