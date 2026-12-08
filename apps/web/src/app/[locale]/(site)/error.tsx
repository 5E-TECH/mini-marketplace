'use client';

import { ErrorState } from '@/components/feedback/ErrorState';

/**
 * Sayt sahifasi xatosi (katalog, mahsulot, qidiruv, aksiyalar… API 500 yoki javob bermadi): sarlavha, menyu, qidiruv
 * va footer joyida qoladi — mijoz boshqa sahifaga o'ta oladi. «Qayta urinish» — Next `retry()`: sahifa serverdan
 * qayta olinadi (forma va savat brauzerda — yo'qolmaydi).
 */
export default function SiteError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="flex-1 pt-10 pb-16 md:pt-14">
      <ErrorState error={error} retry={retry} />
    </main>
  );
}
