import { useEffect } from 'react';

export const APP_TITLE = 'Nafis admin';

/** Brauzer tabidagi nom: «Buyurtmalar · Nafis admin» */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_TITLE}` : APP_TITLE;
  }, [title]);
}
