import { useEffect } from 'react';
import { BRAND_NAME } from '@/components/Logo';

export const APP_TITLE = `${BRAND_NAME} admin`;

/** Brauzer tabidagi nom: «Buyurtmalar · Tarvuz market admin» */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_TITLE}` : APP_TITLE;
  }, [title]);
}
