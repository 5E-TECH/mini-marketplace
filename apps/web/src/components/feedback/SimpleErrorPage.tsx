'use client';

import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { useLocale } from '@/i18n/provider';
import { ErrorState } from './ErrorState';

/**
 * Sayt sarlavhasisiz xato sahifasi: oddiy sarlavha (logotip, til) va «Sahifani ochib boʻlmadi», «Qayta urinish»,
 * «Bosh sahifaga», xato kodi. `[locale]/error.tsx` (brauzerda chiziladi) va reklama buyurtma sahifasining API xatosi
 * (`OrderPageError`, HTML ning o'zida — JavaScript'siz ham) — ikkalasi bir xil ko'rinadi.
 */
export function SimpleErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const locale = useLocale();
  return (
    <>
      <SimpleHeader locale={locale} />
      <main className="flex-1 pt-10 pb-16 md:pt-14">
        <ErrorState error={error} retry={retry} />
      </main>
    </>
  );
}
