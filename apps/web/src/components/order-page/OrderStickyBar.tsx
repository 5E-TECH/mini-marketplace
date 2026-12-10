'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useLocale, useT } from '@/i18n/provider';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { formatPrice } from '@/lib/format';

interface OrderStickyBarProps {
  /** Forma bo'limining id si (`#buyurtma`) */
  formId: string;
  /** Formadagi birinchi maydon — bosilganda fokus shunga */
  focusId?: string;
  price: number;
  /** Chegirmada — eski narx (chizilgan) */
  oldPrice: number | null;
}

/**
 * Telefonda pastdagi doimiy «Buyurtma berish» (TZ 4.1, maket MobileOrderPage): narx va tugma, bosilsa formaga olib
 * boradi va ism maydoniga fokus beradi. Forma ekranda ko'rinib turganda yashirinadi — maydonlar va «Buyurtma berish»
 * ustiga tushmaydi, klaviatura ochilganda ham chiqmaydi. Desktopda yo'q (forma o'ng ustunda doim ko'rinadi).
 *
 * Sahifa oxirida `sticky` — footer ustiga tushmaydi, iPhone pastki chizig'i (safe area) uchun joy qoldiriladi.
 * Klaviatura bilan fokuslangan element panel ostida qolmaydi (`scroll-padding-bottom` panel balandligicha). Formaning
 * ixcham «Buyurtma berish» i (`useKeepSubmitVisible`, `data-pinned`) ko'ringanda panel yashirinadi.
 * JS yuklanmaguncha yashirin (forma ekranda bo'lsa birdan chiqib-yo'qolmasin) — faqat CSS bilan (`visibility`), `inert`
 * server HTML ida yo'q: JS o'chiq bo'lsa panel doim ko'rinadi va oddiy `#buyurtma` havolasi bo'lib ishlaydi.
 */
export function OrderStickyBar({ formId, focusId, price, oldPrice }: OrderStickyBarProps) {
  const t = useT();
  const locale = useLocale();
  /** `null` — hali o'lchanmagan (server HTML, gidratsiya yoki IntersectionObserver yo'q) */
  const [visible, setVisible] = useState<boolean | null>(null);
  const hidden = visible !== true;
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = document.getElementById(formId);
    // IntersectionObserver yo'q (2019 dan oldingi brauzer) — panel chiqmaydi, forma sahifada baribir bor
    if (!form || typeof IntersectionObserver === 'undefined') return;
    // Forma ekranning pastki panel egallagan qismidan yuqorida ko'rinsa — panel kerak emas
    const bar = barRef.current?.offsetHeight ?? 80;
    const observer = new IntersectionObserver(([entry]) => setVisible(!entry?.isIntersecting), {
      rootMargin: `0px 0px -${bar}px 0px`,
    });
    observer.observe(form);
    return () => observer.disconnect();
  }, [formId]);

  /*
   * Panel klaviatura bilan fokuslangan elementni yopmasin (WCAG 2.4.11): fokus va `scrollIntoView` elementni panel
   * balandligicha yuqoriroqqa olib chiqadi. Panel yashirin turganda ham qo'yiladi — Tab bilan formadan pastga
   * o'tilganda panel fokusdan keyin chiqadi (kuzatuvchi kechikadi). Desktopda panel yo'q (balandlik 0) — qo'yilmaydi.
   */
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const root = document.documentElement;
    const apply = () => {
      const height = bar.offsetHeight;
      if (height > 0) root.style.scrollPaddingBottom = `${height}px`;
      else root.style.removeProperty('scroll-padding-bottom');
    };
    apply();
    // Burilish, shrift yoki md chegarasi — balandlik o'zgaradi
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    observer?.observe(bar);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('scroll-padding-bottom');
    };
  }, []);

  const toForm = (event: MouseEvent<HTMLAnchorElement>) => {
    const form = document.getElementById(formId);
    if (!form) return;
    event.preventDefault();
    form.scrollIntoView({ block: 'start' });
    const field = focusId ? document.getElementById(focusId) : null;
    field?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={barRef}
      data-toast-avoid
      inert={visible === false}
      aria-hidden={visible === false || undefined}
      className={cn(
        'sticky bottom-0 z-30 flex items-center gap-3 border-t border-line bg-white px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))] transition-[translate,opacity,visibility] duration-200 motion-reduce:transition-none md:hidden',
        hidden ? 'invisible pointer-events-none translate-y-full opacity-0' : 'visible translate-y-0 opacity-100',
        '[@media(scripting:none)]:pointer-events-auto [@media(scripting:none)]:visible [@media(scripting:none)]:translate-y-0 [@media(scripting:none)]:opacity-100',
        // Klaviatura ustida formaning ixcham «Buyurtma berish» i ko'rinsa — bir vaqtda bitta panel
        '[:root:has([data-pinned])_&]:invisible',
      )}
    >
      <p className="flex shrink-0 flex-col">
        <span
          className={cn(
            'font-display text-lg leading-6 font-extrabold whitespace-nowrap',
            oldPrice ? 'text-sale' : 'text-ink',
          )}
        >
          {oldPrice && <span className="sr-only">{t('price.current')} </span>}
          {formatPrice(price, locale)}
        </span>
        {oldPrice && (
          <s className="text-xs leading-4 whitespace-nowrap text-muted">
            <span className="sr-only">{t('price.old')} </span>
            {formatPrice(oldPrice, locale)}
          </s>
        )}
      </p>
      <a
        href={`#${formId}`}
        onClick={toForm}
        className={buttonClass({}, 'min-w-0 flex-1 px-3 whitespace-normal text-center leading-5')}
      >
        {t('orderPage.form.submit')}
      </a>
    </div>
  );
}
