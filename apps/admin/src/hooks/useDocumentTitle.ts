import { useEffect } from 'react';
import { BRAND_NAME } from '@/components/Logo';

export const APP_TITLE = `${BRAND_NAME} admin`;

/** Brauzer tabidagi nom: «Buyurtmalar · Tarvuz market admin» */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_TITLE}` : APP_TITLE;
  }, [title]);
}

/**
 * Sahifa ichidagi qism (masalan, ro'yxat yonidagi buyurtma paneli) o'z nomini qo'yadi, yopilganda esa sahifa nomi
 * qaytadi («Buyurtma #1048 · Tarvuz market admin» → «Buyurtmalar · Tarvuz market admin»). Sahifaning o'zi `useDocumentTitle` bilan.
 */
export function useNestedDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · ${APP_TITLE}`;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
