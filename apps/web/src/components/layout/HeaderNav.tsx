'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent } from 'react';
import { ChevronDownIcon } from '@/components/icons';
import { cn } from '@/lib/cn';
import { navCurrent } from './nav-current';

export interface HeaderNavLink {
  href: string;
  label: string;
  /**
   * Shu bo'limga kiradigan boshqa kategoriyalar (bolalari) — ularning sahifasida ham shu havola belgilanadi. Mahsulotsiz
   * bola kategoriyani menyu API'si bermaydi: eski havoladan ochilgan bo'sh sahifada bo'lim belgilanmaydi.
   */
  slugs?: string[];
}

/** Desktop sarlavha qatorining o'lchamlari, px */
export interface HeaderNavMetrics {
  /** Navigatsiyaga qoladigan joy: qator eni − logotip, til va savat, qidiruvning eng kichik eni va oraliqlar */
  available: number;
  /** Kategoriya havolalari eni, tartib bilan */
  items: number[];
  /** Kategoriyalar orasidagi oraliq */
  gap: number;
  /** «Aksiyalar» havolasi oldidagi oraliq bilan; yo'q bo'lsa — 0 */
  promo: number;
  /** «Yana» tugmasi oldidagi oraliq bilan */
  more: number;
}

/**
 * Nechta kategoriya qatorga sig'adi. Hammasi sig'sa — «Yana» yo'q; sig'masa — «Yana» uchun joy qoldirib, boshidan
 * nechtasi sig'sa shuncha, qolgani «Yana» ichida. Hisob faqat qator o'lchamidan: «Yana» ko'rinib turgani natijaga
 * ta'sir qilmaydi (oyna kengaysa kategoriyalar qatorga qaytadi).
 */
export function fitHeaderNav({ available, items, gap, promo, more }: HeaderNavMetrics): number {
  const total = items.reduce((sum, width, index) => sum + width + (index ? gap : 0), 0);
  if (total + promo <= available) return items.length;
  const budget = available - promo - more;
  let used = 0;
  let count = 0;
  for (const width of items) {
    const next = used + (count ? gap : 0) + width;
    if (next > budget) break;
    used = next;
    count += 1;
  }
  return count;
}

const px = (value: string | undefined) => Number.parseFloat(value ?? '') || 0;
const widthOf = (element: Element) => element.getBoundingClientRect().width;

/**
 * Sarlavha qatoridan o'lchamlar. Qator qo'shnilari (logotip, qidiruv, til va savat) — hozirgi eni bilan; o'sadigan
 * qo'shni (qidiruv) — eng kichik eni bilan: kategoriyalar sig'maguncha u shu engacha qisqaradi.
 * Yashirilgan kategoriyalar ham o'lchanadi (`absolute` — qatordan chiqarilgan, eni o'zgarmaydi). Ro'yxatdan faqat
 * havolalar: boshidagi eni 0 li tirgak hisobga kirmaydi.
 */
function readMetrics(nav: HTMLElement, list: HTMLElement, more: HTMLElement, promo: HTMLElement | null) {
  const row = nav.parentElement;
  if (!row) return null;
  const rowStyle = getComputedStyle(row);
  // Ko'rinmas qo'shni (oqimdagi `<template>` va h.k.) qatorda joy va oraliq olmaydi
  const siblings = Array.from(row.children).filter(
    (child) => child !== nav && getComputedStyle(child).display !== 'none',
  );
  const fixed = siblings.reduce((sum, child) => {
    const style = getComputedStyle(child);
    return sum + (px(style.flexGrow) > 0 ? px(style.minWidth) : widthOf(child));
  }, 0);
  const navGap = px(getComputedStyle(nav).columnGap);
  return {
    available:
      widthOf(row) -
      px(rowStyle.paddingLeft) -
      px(rowStyle.paddingRight) -
      fixed -
      px(rowStyle.columnGap) * siblings.length,
    items: Array.from(list.children)
      .filter((child) => child.tagName === 'A')
      .map(widthOf),
    gap: px(getComputedStyle(list).columnGap),
    promo: promo ? widthOf(promo) + navGap : 0,
    more: widthOf(more) + navGap,
  } satisfies HeaderNavMetrics;
}

const itemClass = 'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap no-underline';
/**
 * Hozir ochiq bo'lim: matn tagida o'z rangidagi chiziq. Matn qalinligi o'zgarmaydi va chiziq joy olmaydi — havola eni
 * bir xil qoladi (sig'ish hisobi va qo'shni havolalar siljimaydi). `border` — yuqori kontrast rejimida ham ko'rinadi.
 */
const currentClass = 'relative after:absolute after:inset-x-0 after:bottom-1.5 after:border-b-2 after:border-current';

interface Props {
  /** «Kategoriyalar» */
  label: string;
  /** Kategoriyalar (`HEADER_CATEGORY_LIMIT` gacha) va kerak bo'lsa «Barcha kategoriyalar» */
  links: HeaderNavLink[];
  /** «Aksiyalar» — doim qatorda */
  promo: HeaderNavLink | null;
  /** «Yana»: JS bilan — ochiladigan ro'yxat tugmasi, JS o'chiq bo'lsa — shu havola (katalog, hamma kategoriyalar) */
  more: HeaderNavLink;
}

/**
 * Desktop sarlavhadagi kategoriyalar (FE-02): sarlavha har qanday enda bitta qatorda qoladi (maket). Sig'maganlari
 * «Yana» ochiladigan ro'yxatiga o'tadi, «Aksiyalar» doim ko'rinadi. Tab tartibi: kategoriyalar → «Yana» (ochiq bo'lsa
 * — ichidagi havolalar) → «Aksiyalar» → qidiruv. Esc, tashqarini bosish yoki fokus chiqib ketishi ro'yxatni yopadi.
 *
 * O'lchash JavaScript bilan (`ResizeObserver`: oyna eni, shrift yuklanishi, savat soni). Undan oldin (server HTML)
 * ham qator bitta: sig'magan kategoriyalar ikkinchi qatorga o'tadi va kesiladi (`overflow-hidden`), birinchisi ham
 * sig'masa — u ham (yarmi kesilib ko'rinmaydi). JS o'chiq bo'lsa sarlavha baribir to'liq: «Yana» — katalogga havola
 * (`<noscript>`, sig'magan kategoriyalar o'sha yerda), qatordagi kategoriyalar bo'sh joyga yoyiladi (kesilganidan
 * keyin teshik qolmaydi), birinchisi sig'masa — «Kiy…» bo'lib qisqaradi (tor oynada ham «Yana» oldida bo'sh joy
 * qolmaydi).
 */
export function HeaderNav({ label, links, promo, more }: Props) {
  const pathname = usePathname();
  const panelId = useId();
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const promoRef = useRef<HTMLAnchorElement>(null);
  // null — hali o'lchanmagan (server HTML): hammasi qatorda, sig'magani kesiladi
  const [count, setCount] = useState<number | null>(null);
  // Ro'yxat qaysi sahifada ochilgan: boshqa sahifaga o'tilsa o'zi yopiladi
  const [openAt, setOpenAt] = useState<string | null>(null);

  const shown = Math.min(count ?? links.length, links.length);
  const overflow = links.slice(shown);
  const open = openAt === pathname && overflow.length > 0;
  const currentOf = (link: HeaderNavLink) => navCurrent(pathname, link.href, link.slugs);
  // Ochiq bo'lim qatorga sig'magan — «Yana» belgilanadi (ro'yxat ichida bo'limning o'zi ham)
  const overflowCurrent = overflow.some(currentOf);
  const promoCurrent = promo ? currentOf(promo) : undefined;
  const linksKey = links.map((link) => `${link.href} ${link.label}`).join('\n');

  useLayoutEffect(() => {
    const nav = navRef.current;
    const list = listRef.current;
    const more = moreRef.current;
    if (!nav || !list || !more) return;
    const update = () => {
      const metrics = readMetrics(nav, list, more, promoRef.current);
      if (!metrics) return;
      const next = fitHeaderNav(metrics);
      setCount((prev) => (prev === next ? prev : next));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    // Qator (oyna eni), qo'shnilar (savat soni), havolalar va «Yana» (shrift yuklanishi) o'zgarsa — qayta hisob
    const observer = new ResizeObserver(update);
    const row = nav.parentElement;
    for (const element of [row, ...Array.from(row?.children ?? []), ...Array.from(list.children), more]) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [linksKey]);

  // Ro'yxat ochiq: tashqarini bosish yoki Esc yopadi. Esc da fokus ro'yxat ichida bo'lsa — «Yana» tugmasiga qaytadi
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setOpenAt(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpenAt(null);
      if (moreRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  /** Fokus «Yana» va uning ro'yxatidan chiqdi (Tab) — yopiladi */
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpenAt(null);
  };

  return (
    // JS'siz oraliq 18 px: «Yana» havolasi (~36 px) qo'shilsa ham 1280 px da seed'dagi 5 kategoriya qatorda qoladi
    <nav
      ref={navRef}
      aria-label={label}
      className="relative flex min-w-0 items-center gap-x-[22px] text-[15px] font-medium noscript:gap-x-[18px]"
    >
      {/* -m-1/p-1: fokus chizig'i kesilmaydi; sig'magan havola ikkinchi qatorga o'tib, ko'rinmay qoladi */}
      {links.length > 0 && (
        <div
          ref={listRef}
          className="relative -m-1 flex h-[52px] min-w-0 flex-wrap gap-x-[22px] gap-y-2 overflow-hidden p-1 noscript:gap-x-[18px]"
        >
          {/*
            Eni 0 li tirgak (oralig'i ham qaytarilgan — joy olmaydi): o'lchanmaguncha birinchi kategoriya ham sig'masa,
            u ham ikkinchi qatorga o'tadi (yarmi kesilib qolmaydi). JS'siz tirgak yo'q: birinchi kategoriya doim qatorda
            va sig'masa «…» bilan qisqaradi — aks holda ro'yxat bo'sh qolib, «Yana» oldida teshik bo'lardi
          */}
          <span aria-hidden="true" className="-mr-[22px] h-11 w-0 shrink-0 noscript:hidden" />
          {links.map((link, index) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={currentOf(link)}
              className={cn(
                itemClass,
                // JS'siz: qatordagilar bo'sh joyga yoyiladi — kesilgan kategoriya o'rnida teshik qolmaydi
                'text-ink hover:text-brand noscript:grow noscript:justify-center',
                // JS'siz birinchisi sig'masa — qisqaradi («Kiy…»); JS bilan sig'magani «Yana» da, qisqarmaydi
                index === 0 && 'noscript:min-w-0 noscript:shrink',
                index < shown && currentOf(link) && `${currentClass} text-brand`,
                index >= shown && 'invisible absolute',
              )}
            >
              {index === 0 ? <span className="noscript:truncate">{link.label}</span> : link.label}
            </Link>
          ))}
        </div>
      )}
      {/* «Yana» doim chiziladi (eni o'lchanadi), kerak bo'lmasa ko'rinmaydi va qatordan tashqarida */}
      <div ref={moreRef} onBlur={onBlur} className={cn('relative shrink-0', !overflow.length && 'invisible absolute')}>
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={overflow.length ? panelId : undefined}
          aria-current={overflowCurrent ? 'true' : undefined}
          aria-hidden={overflow.length ? undefined : true}
          tabIndex={overflow.length ? undefined : -1}
          onClick={() => setOpenAt(open ? null : pathname)}
          className={cn(
            itemClass,
            'gap-1 text-ink hover:text-brand',
            open && 'text-brand',
            overflowCurrent && `${currentClass} text-brand`,
          )}
        >
          {more.label}
          <ChevronDownIcon
            size={16}
            strokeWidth={2}
            className={cn('transition-transform duration-150', open && 'rotate-180')}
          />
        </button>
        {overflow.length > 0 && (
          <div
            id={panelId}
            hidden={!open}
            className="absolute top-full left-0 z-40 mt-1 w-max max-w-80 min-w-[200px] rounded-[16px] border border-line bg-white p-2 shadow-[0_18px_48px_rgb(22_24_29/0.18)]"
          >
            <ul>
              {overflow.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setOpenAt(null)}
                    aria-current={currentOf(link)}
                    className={cn(
                      'flex min-h-11 items-center rounded-btn-sm px-3 text-[15px] font-medium text-ink no-underline hover:bg-surface hover:text-brand',
                      currentOf(link) &&
                        'bg-surface font-semibold text-brand shadow-[inset_3px_0_0_var(--color-brand)]',
                    )}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {/*
        JS o'chiq: «Yana» tugmasi ishlamaydi va qaysi kategoriya sig'maganini o'lchab bo'lmaydi — o'rnida katalogga
        havola (hamma kategoriyalar o'sha yerda). JS bilan `<noscript>` chizilmaydi va joy olmaydi.
      */}
      {links.length > 0 && (
        <noscript className="shrink-0">
          <Link href={more.href} className={cn(itemClass, 'text-ink hover:text-brand')}>
            {more.label}
          </Link>
        </noscript>
      )}
      {promo && (
        <Link
          ref={promoRef}
          href={promo.href}
          aria-current={promoCurrent}
          className={cn(itemClass, 'font-semibold text-sale hover:text-sale-ink', promoCurrent && currentClass)}
        >
          {promo.label}
        </Link>
      )}
    </nav>
  );
}
