import type { ReactNode } from 'react';

/**
 * Blokning birinchi kartochkalari rasmi darhol yuklanadimi (mobilda LCP): aniq qiymat yoki yuqoridagi bloklarni
 * kutadigan funksiya (`eagerChain`). Funksiya blokning o'z ma'lumoti kelgandan keyin chaqiriladi.
 */
export type EagerFlag = boolean | (() => Promise<boolean>);

export const resolveEager = async (eager: EagerFlag | undefined): Promise<boolean> =>
  typeof eager === 'function' ? eager() : Boolean(eager);

/**
 * Yuqoridagi bloklar ko'pi bilan shuncha kutiladi (blokning o'z ma'lumoti tayyor bo'lgach). Bitta sahifaning
 * so'rovlari parallel — odatda bir-biridan o'nlab ms farq qiladi. Yuqoridagisi sekin bo'lsa — bu blok uni kutib
 * qolmaydi (FE-03 C «sekin blok boshqalarini kutdirmaydi»), rasmlari lazy.
 */
export const EAGER_WAIT_MS = 150;

function atMost(value: Promise<boolean>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  return Promise.race([value, late]).finally(() => clearTimeout(timer));
}

/**
 * Bosh sahifadagi mahsulotlar bloklari (admin tartibida, oxirida «Barcha mahsulotlar») — rasmlari darhol
 * yuklanadigani kartochkasi chiqqan birinchisi. Yuqoridagi blok bo'sh chiqsa (aksiya yo'q, yangi/xit belgilanmagan)
 * — keyingisi. Bloklar shu tartibda `block()` bilan boshlanadi; har biri faqat o'zidan yuqoridagilarni kutadi.
 */
export function eagerChain(waitMs = EAGER_WAIT_MS) {
  /** Yuqoridagi bloklardan biri kartochka chiqardi */
  let above: Promise<boolean> = Promise.resolve(false);
  return function block<T extends ReactNode>(start: (eager: EagerFlag) => Promise<T>): Promise<T> {
    const before = above;
    const content = start(() =>
      atMost(
        before.then((found) => !found),
        waitMs,
      ),
    );
    const shown = content.then(Boolean, () => false);
    // Yuqorida kartochka chiqqani ma'lum bo'lishi bilan — pastdagilar sekin blokni kutmaydi (baribir lazy)
    above = new Promise<boolean>((resolve) => {
      void before.then((found) => found && resolve(true));
      void shown.then((here) => here && resolve(true));
      void Promise.all([before, shown]).then(([found, here]) => resolve(found || here));
    });
    return content;
  };
}
