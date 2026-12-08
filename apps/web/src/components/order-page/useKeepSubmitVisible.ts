'use client';

import { useEffect, type RefObject } from 'react';

/** Klaviatura ochilib bo'lishini kutish (iOS/Android animatsiyasi) */
const SETTLE_MS = 150;
/** Maydon va tugma ekran chetiga yopishmasin */
const GAP = 12;
/** Ixcham tugma ko'rsatilganda unga `data-pinned` qo'yiladi (CSS shu bilan ko'rsatadi, pastki panel yashirinadi) */
const PINNED = 'data-pinned';
/**
 * Klaviatura ochiq: ko'rinadigan qism eng katta balandligidan kamida shuncha past (manzil satri ~56 px). Klaviatura
 * yopilib maydon fokusda qolsa (Android «Orqaga») — ixcham tugma kerak emas, pastki panel o'z ishini qiladi.
 */
const KEYBOARD_MIN = 120;

/**
 * Telefonda maydon bosilib klaviatura ochilganda faol maydon ham, «Buyurtma berish» tugmasi ham ko'rinib tursin
 * (FE-08 S): brauzer faqat maydonni ko'rsatadi, tugma klaviatura ostida qolishi mumkin. Ko'rinadigan qism —
 * `visualViewport` (klaviaturasiz qism).
 *
 * - Ikkalasi sig'sa — sahifa tugma ko'rinadigan qilib suriladi.
 * - Sig'masa (kichik telefon: iPhone SE da klaviatura bilan ~340 px, ism maydonidan tugmagacha esa ~346 px) —
 *   ko'rinadigan qismning pastida ixcham «Buyurtma berish» (`pinnedRef`) chiqadi; u maydonni yopsa, maydon
 *   va xato matni undan yuqoriga suriladi. Maydondan chiqilsa, klaviatura yopilsa yoki asl tugma ko'rinsa —
 *   yashiriladi. U ko'ringanda pastki doimiy panel (`OrderStickyBar`) yashirinadi — bir vaqtda bittasi.
 * - Forma balandligi o'zgarsa (yuborishda xato chiqdi) — qayta tekshiriladi: fokus o'sha maydonda qolganda
 *   `focusin` bo'lmaydi.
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
    /*
     * Har kenglik (portret/landshaft) uchun to'liq — klaviaturasiz — balandlik. Klaviatura ochiq holda burilsa: yangi
     * kenglikda layout viewport (`innerHeight`) klaviatura bilan kichraymaydi; eski kenglikka qaytganda — eslab
     * qolingani. Aks holda klaviatura bir marta yopilmaguncha ixcham tugma chiqmasdi.
     * Cheklovlar (ma'lum, qabul qilingan):
     * - xotira kamaymaydi: split-screen/ko'p oynada oyna avval ko'rilgan kenglikda pasaytirilsa, ixcham tugma
     *   klaviaturasiz ham chiqishi mumkin (maydon fokusda, asl tugma ko'rinmayotganda; ishlaydi, faqat ortiqcha);
     * - klaviatura `innerHeight` ni ham qisqartiradigan brauzerlarda (resizes-content WebView): kenglik birinchi marta
     *   klaviatura ochiq holda ko'rilsa (masalan, klaviatura bilan burilganda) — o'sha kenglikda klaviatura bir marta
     *   yopilguncha ixcham tugma chiqmaydi. Avval klaviaturasiz ko'rilgan kenglikda (landshaftda ham) chiqadi.
     */
    const fullHeights = new Map<number, number>();
    /** O'lchaydi (har `resize` da ham) va klaviatura ochiqmi */
    const keyboardOpen = () => {
      const width = Math.round(viewport.width * viewport.scale);
      const height = viewport.height * viewport.scale;
      const full = Math.max(fullHeights.get(width) ?? 0, window.innerHeight, height);
      fullHeights.set(width, full);
      return full - height > KEYBOARD_MIN;
    };
    keyboardOpen();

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
      if (focusedField() && submitHidden && keyboardOpen()) {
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
      // Ixcham tugma maydonni va uning xato matnini yopmasin
      if (!pinned?.hasAttribute(PINNED)) return;
      const message = field.id ? document.getElementById(`${field.id}-message`) : null;
      const fieldBottom = Math.max(field.getBoundingClientRect().bottom, message?.getBoundingClientRect().bottom ?? 0);
      const cover = fieldBottom - (bottom - pinned.offsetHeight);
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

    // Xato matni chiqdi yoki yo'qoldi — forma balandligi o'zgaradi
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    resized?.observe(form);
    form.addEventListener('focusin', schedule);
    form.addEventListener('focusout', follow);
    const onResize = () => {
      keyboardOpen();
      schedule();
    };
    viewport.addEventListener('resize', onResize);
    viewport.addEventListener('scroll', follow);
    window.addEventListener('scroll', follow, { passive: true });
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      resized?.disconnect();
      form.removeEventListener('focusin', schedule);
      form.removeEventListener('focusout', follow);
      viewport.removeEventListener('resize', onResize);
      viewport.removeEventListener('scroll', follow);
      window.removeEventListener('scroll', follow);
      pinned?.removeAttribute(PINNED);
    };
  }, [formRef, submitRef, pinnedRef]);
}
