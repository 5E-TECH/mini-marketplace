'use client';

import { NotFoundView } from '@/components/pages/NotFoundView';
import { useLocale, useT } from '@/i18n/provider';

/** Sahifa `notFound()` chaqirsa (o'chirilgan mahsulot va h.k.). Mos yo'l yo'q manzil — `app/global-not-found.tsx`. */
export default function NotFound() {
  return <NotFoundView locale={useLocale()} t={useT()} />;
}
