'use client';

import './globals.css';

/**
 * Eng oxirgi himoya: layout'ning o'zi yiqilsa ham oq ekran chiqmaydi.
 * Bu yerda lug'at yo'q, shuning uchun matn ikki tilda.
 */
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="uz">
      <body className="flex min-h-dvh items-center justify-center p-6">
        <main className="flex max-w-md flex-col items-center gap-3 text-center">
          <p className="font-display text-2xl font-extrabold">
            nafis<span className="text-sale">.</span>
          </p>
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
