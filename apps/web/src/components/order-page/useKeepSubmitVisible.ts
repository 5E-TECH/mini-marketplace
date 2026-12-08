'use client';

import { useEffect, type RefObject } from 'react';

/** Klaviatura ochilib bo'lishini kutish (iOS/Android animatsiyasi) */
const SETTLE_MS = 150;
/** Maydon va tugma ekran chetiga yopishmasin */
const GAP = 12;
/** Ixcham tugma ko'rsatilganda unga `data-pinned` qo'yiladi (CSS shu bilan ko'rsatadi) */
const PINNED = 'data-pinned';

/**
 * Telefonda maydon bosilib klaviatura ochilganda faol maydon ham, «Buyurtma berish» tugmasi ham ko'rinib tursin
 * (FE-08 S): brauzer faqat maydonni ko'rsatadi, tugma klaviatura ostida qolishi mumkin. Ko'rinadigan qism —
 * `visualViewport` (klaviaturasiz qism).
 *
 * - Ikkalasi sig'sa — sahifa tugma ko'rinadigan qilib suriladi.
 * - Sig'masa (kichik telefon: iPhone SE da klaviatura bilan ~340 px, ism maydonidan tugmagacha esa ~346 px) —
 *   ko'rinadigan qismning pastida ixcham «Buyurtma berish» (`pinnedRef`) chiqadi; u maydonni yopsa, maydon
 *   undan yuqoriga suriladi. Maydondan chiqilsa yoki asl tugma ko'rinsa — yashiriladi.
 *
 * Faqat sensorli ekranlarda: desktopda maydonni bosganda sahifa o'z-o'zidan surilmasin.
 */
export function useKeepSubmitVisible(
  formRef: RefObject<HTMLElement | null>,
  submitRef: RefObject<HTMLElement | null>,
  pinnedRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const form = formRef.current;
    const pinned = pinnedRef.current;
    const viewport = window.visualViewport;
    if (!form || !viewport || !window.matchMedia?.('(pointer: coarse)').matches) return;
    let timer: number | undefined;
    let frame = 0;

    /** Formadagi faol maydon (tugma yoki tasdiq oynasi emas) */
    const focusedField = () => {
      const field = document.activeElement;
      if (!(field instanceof HTMLElement) || !form.contains(field)) return null;
      return field.matches('input, textarea, select') ? field : null;
    };

    /** Ixcham tugma: maydon faol va asl tugma ko'rinmasa — ko'rinadigan qismning pastida, aks holda yashirin */
    const place = () => {
      const submit = submitRef.current;
      if (!pinned || !submit) return;
      const rect = submit.getBoundingClientRect();
      const visibleTop = viewport.offsetTop;
      const visibleBottom = viewport.offsetTop + viewport.height;
      const submitHidden = rect.top < visibleTop || rect.bottom > visibleBottom;
      if (focusedField() && submitHidden) {
        pinned.setAttribute(PINNED, '');
        // `fixed top-0` — layout viewport ga nisbatan; klaviatura faqat visual viewport ni kichraytiradi
        pinned.style.transform = `translateY(${visibleBottom - pinned.offsetHeight}px)`;
      } else {
        pinned.removeAttribute(PINNED);
      }
    };

    const ensure = () => {
      const field = focusedField();
      const submit = submitRef.current;
      if (!submit || !field) return place();
      const top = viewport.offsetTop + GAP;
      const bottom = viewport.offsetTop + viewport.height - GAP;
      const fieldRect = field.getBoundingClientRect();
      const submitRect = submit.getBoundingClientRect();
      const overflow = submitRect.bottom - bottom;
      // Maydon hali ko'rinmaydi — brauzer o'zi suradi
      if (fieldRect.top < top || fieldRect.bottom > bottom) return place();
      if (overflow > 0 && submitRect.bottom - fieldRect.top <= bottom - top) window.scrollBy({ top: overflow });
      place();
      // Ixcham tugma maydonni yopmasin
      if (!pinned?.hasAttribute(PINNED)) return;
      const cover = field.getBoundingClientRect().bottom - (bottom - pinned.offsetHeight);
      if (cover > 0) {
        window.scrollBy({ top: cover });
        place();
      }
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(ensure, SETTLE_MS);
    };
    /** Sahifa surilganda yoki fokus chiqqanda — faqat ixcham tugma holati (sahifa surilmaydi) */
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };

    form.addEventListener('focusin', schedule);
    form.addEventListener('focusout', follow);
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', follow);
    window.addEventListener('scroll', follow, { passive: true });
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      form.removeEventListener('focusin', schedule);
      form.removeEventListener('focusout', follow);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', follow);
      window.removeEventListener('scroll', follow);
      pinned?.removeAttribute(PINNED);
    };
  }, [formRef, submitRef, pinnedRef]);
}
