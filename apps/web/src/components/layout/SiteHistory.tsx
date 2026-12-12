'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { markHistoryEntry, markTraversedEntry } from '@/lib/navigation/site-history';

/**
 * Har tarix yozuviga «qaysi sahifadan kelingan» belgisi (`lib/navigation/site-history`): savatning «←» tugmasi mijozni
 * kelgan sahifasiga (mahsulotga) qaytaradi, reklamadan to'g'ridan-to'g'ri ochilganda — bosh sahifaga. `[locale]`
 * layoutida turadi — reklama buyurtma sahifasidan (`/order/<slug>`) saytga o'tish ham hisobga olinadi. Next yangi
 * yozuvni effektlardan oldin qo'shadi, shuning uchun bu yerda `history.state` allaqachon yangi sahifaniki.
 * Telefonning «Orqaga»/«Oldinga» si (`popstate`) yangi o'tishdan ajratiladi: u yozuv qo'shmaydi, borini qaytaradi.
 */
export function SiteHistory() {
  const pathname = usePathname();
  useEffect(() => {
    markHistoryEntry();
  }, [pathname]);
  useEffect(() => {
    window.addEventListener('popstate', markTraversedEntry);
    return () => window.removeEventListener('popstate', markTraversedEntry);
  }, []);
  return null;
}
