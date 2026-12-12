import { headers } from 'next/headers';
import { cache, type Key, type ReactElement, type ReactNode } from 'react';
import { NavSuspense } from './NavSuspense';

/**
 * Birinchi ochilishda sahifa mazmuni ko'pi bilan shuncha kutiladi (so'rovdagi birinchi chegaradan hisoblanadi).
 * Tayyor bo'lsa — HTML ning o'zida (JavaScript'siz ham ko'rinadi, FE-01 TC2). Kechiksa — sarlavha va skeleton darhol,
 * mazmun oqimda (FE-03 C «API sekin (3 s) → skeleton», FE-13 TC2). Oddiy API javobi (≈ 50–300 ms) shunga sig'adi.
 */
export const INLINE_BUDGET_MS = 800;

/**
 * Muddat butun so'rov uchun bitta: bosh sahifa bloklari parallel kutadi, birinchi bayt jami ≤ 800 ms kechikadi
 * (har chegara o'z 800 ms ini kutsa, ketma-ket chegaralar yig'ilib qolardi).
 */
const budgetStart = cache(() => Date.now());

type Outcome = 'ready' | 'failed' | 'late';

/** Mazmun muddat ichida tayyor bo'ldimi, xato berdimi yoki kechikdimi */
async function settle(content: Promise<unknown>): Promise<Outcome> {
  const left = Math.max(0, budgetStart() + INLINE_BUDGET_MS - Date.now());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Outcome>((resolve) => {
    timer = setTimeout(() => resolve('late'), left);
  });
  try {
    return await Promise.race([
      content.then(
        (): Outcome => 'ready',
        (): Outcome => 'failed',
      ),
      late,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sayt ichidagi o'tish (Link, filtr, `router.refresh()`): Next routeri sahifani `fetch()` bilan so'raydi —
 * `Sec-Fetch-Dest: empty`. Hujjat (birinchi ochilish, yangilash, JavaScript'siz forma) — `document` yoki sarlavhasiz
 * (bot, curl). Next o'zining `RSC` sarlavhasini `headers()` dan yashiradi.
 */
async function isInSiteNavigation(): Promise<boolean> {
  return (await headers()).get('sec-fetch-dest') === 'empty';
}

interface InlineWhenReadyProps {
  /** Mazmun — allaqachon boshlangan render (async server komponentini funksiya sifatida chaqirish natijasi) */
  content: Promise<Awaited<ReactNode>>;
  /** Skeleton (SiteStates «Yuklanish») */
  fallback: ReactNode;
}

/**
 * Sahifa mazmuni: birinchi ochilishda HTML ning o'zidami yoki skeleton bilan oqimdami — mazmun holatiga qarab.
 *
 * - Muddat ichida tayyor — chegarasiz (`NavSuspense`): to'liq mazmun HTML da, JavaScript'siz ham (FE-01 TC2).
 * - Kechikdi — oddiy `Suspense` (`stream`): sarlavha va skeleton darhol, mazmun keyin (FE-03 C, FE-13 TC2).
 * - Xato berdi — ham `stream`: xato chegara ichida qoladi, klientda `error.tsx` («Qayta urinish») sarlavha va footer
 *   bilan, HTTP 200 (FE-01 TC6, FE-13 TC4). Chegarasiz bo'lsa butun javob bo'sh 500 sahifa bo'lardi.
 * - Sayt ichidagi o'tishda kutilmaydi: yangi `NavSuspense` klientda `Suspense` — skeleton darhol (FE-13), filtrda
 *   esa eski ro'yxat joyida turadi.
 *
 * Mazmun funksiya sifatida chaqirilgan async server komponenti (`CatalogView(props)`): uning hamma so'rovlari va
 * xatolari shu va'dada — qaysi so'rov sekin yoki xato bo'lishidan qat'i nazar. Render bir marta bajariladi.
 */
export async function inlineWhenReady({
  content,
  fallback,
  key,
}: InlineWhenReadyProps & { key?: Key }): Promise<ReactElement> {
  // Va'da qaysi yo'lda bo'lmasin ishlov berilgan: chegaraga berilmay qolsa ham «unhandled rejection» bo'lmaydi
  content.catch(() => undefined);
  if (await isInSiteNavigation()) {
    return (
      <NavSuspense key={key} fallback={fallback}>
        {content}
      </NavSuspense>
    );
  }
  if ((await settle(content)) === 'ready') {
    return (
      <NavSuspense key={key} fallback={fallback}>
        {await content}
      </NavSuspense>
    );
  }
  return (
    <NavSuspense key={key} stream fallback={fallback}>
      {content}
    </NavSuspense>
  );
}

/** Sinxron server komponenti ichida (404 mazmuni) — `inlineWhenReady` ning komponent ko'rinishi */
export async function InlineWhenReady(props: InlineWhenReadyProps): Promise<ReactElement> {
  return inlineWhenReady(props);
}
