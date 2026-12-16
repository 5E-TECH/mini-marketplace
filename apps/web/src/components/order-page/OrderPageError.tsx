'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { SimpleErrorPage } from '@/components/feedback/SimpleErrorPage';

/**
 * Reklama buyurtma sahifasi API dan olinmadi (5xx, 429, tarmoq, vaqt tugadi): xato ko'rinishi sahifaning o'zida —
 * serverda chiziladi, JavaScript'siz ham to'liq (sarlavha, logotip, «Sahifani ochib boʻlmadi», havolalar, xato kodi).
 * `error.tsx` faqat brauzerda chiziladi — u orqali HTML bo'sh `__next_error__` qobig'i bo'lardi (werr-new-02).
 * Ko'rinishi `[locale]/error.tsx` niki bilan bir xil; «Qayta urinish» — sahifani serverdan qayta olish.
 */
export function OrderPageError({ code }: { code: string }) {
  const router = useRouter();
  // Xato kodi — server logidagi yozuv bilan bir xil (`digest` kabi); yangi kod — yangi urinish natijasi
  const error = useMemo(() => ({ digest: code }), [code]);
  return <SimpleErrorPage error={error} retry={() => router.refresh()} />;
}
