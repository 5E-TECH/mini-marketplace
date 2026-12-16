'use client';

import { useSyncExternalStore } from 'react';
import { TarvuzLogo } from '@/components/ui/TarvuzLogo';
import './globals.css';

/** Tab sarlavhasi manzil tilida (lug'at yo'q — matn shu yerda, `error.title` bilan bir xil) */
const TITLE = {
  uz: 'Sahifani ochib boʻlmadi — Tarvuz market',
  ru: 'Не удалось открыть страницу — Tarvuz market',
};

const noSubscribe = () => () => {};

/** Manzil tili (/ru/… → ruscha): ildiz layout yiqilgan, til konteksti yo'q. Serverda (build) — o'zbekcha */
function usePathLocale(): keyof typeof TITLE {
  return useSyncExternalStore(
    noSubscribe,
    () => (window.location.pathname.split('/')[1] === 'ru' ? 'ru' : 'uz'),
    () => 'uz',
  );
}

/**
 * Eng oxirgi himoya: layout'ning o'zi yiqilsa ham oq ekran chiqmaydi.
 * Bu yerda lug'at yo'q, shuning uchun matn ikki tilda. Ildiz layout metadata'si (sarlavha, favicon) ham yo'q —
 * shu yerda beriladi, tab'da xom manzil ko'rinmaydi.
 */
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const locale = usePathLocale();
  return (
    <html lang="uz">
      <head>
        <title>{TITLE[locale]}</title>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-icon.png" />
      </head>
      <body className="flex min-h-dvh items-center justify-center p-6">
        <main className="flex max-w-md flex-col items-center gap-3 text-center">
          <TarvuzLogo className="mb-1" />
          <h1 className="font-display text-h2 font-extrabold">Sahifani ochib boʻlmadi</h1>
          <p lang="ru" className="text-muted">
            Не удалось открыть страницу
          </p>
          <p className="text-body text-ink-2">Bir necha soniyadan soʻng qayta urinib koʻring.</p>
          <div className="mt-3 flex gap-2.5">
            <button
              type="button"
              onClick={() => retry()}
              className="h-[52px] rounded-btn bg-brand px-6 text-base font-semibold text-white"
            >
              Qayta urinish
            </button>
            <a
              href="/"
              className="flex h-[52px] items-center rounded-btn border-[1.5px] border-brand px-6 text-base font-semibold no-underline"
            >
              Bosh sahifa
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
