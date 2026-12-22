'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  InstagramIcon,
  MenuIcon,
  PercentIcon,
  PhoneIcon,
  SearchIcon,
  TelegramIcon,
} from '@/components/icons';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { Logo } from '@/components/ui/Logo';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import type { MenuCategory, ShopInfo } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatPhone, instagramUrl, telegramUrl, telHref } from '@/lib/contacts';
import { ContactLink } from './ContactLink';
import { navCurrent } from './nav-current';

export interface MenuPromo {
  /** Faol aksiyalar nomlari: «Kuzgi aksiya · Sumkalar haftaligi» */
  names: string;
  /** Eng katta chegirma belgisi: «−20%» */
  badge: string | null;
}

interface Props {
  categories: MenuCategory[];
  promo: MenuPromo | null;
  pages: { slug: string; title: string }[];
  shop: ShopInfo;
}

const DESKTOP_QUERY = '(min-width: 900px)';
const contactCols = ['', 'grid-cols-1', 'grid-cols-2', 'grid-cols-3'];
/**
 * Hozir ochiq bo'lim: chapda chiziq (desktopdagi tagidagi chiziqcha o'rnida). Chiziq — soya: yuqori kontrast rejimida
 * chizilmaydi, o'rniga chegara.
 */
const currentClass = 'text-brand shadow-[inset_3px_0_0_var(--color-brand)] forced-colors:border-l-4';

/** Hozir ochiq katalog sahifasi qaysi bo'limda — menyu o'sha bo'lim ochiq holda ochiladi */
function sectionOf(pathname: string, categories: MenuCategory[]): string | null {
  const slug = pathname.match(/^\/[a-z]{2}\/catalog\/([^/?#]+)/)?.[1];
  if (!slug) return null;
  const parent = categories.find((c) => c.slug === slug || c.children.some((child) => child.slug === slug));
  return parent && parent.children.length ? parent.slug : null;
}

/**
 * Mobil menyu: chapdan chiqadigan oyna (`<dialog>`). Ochiq paytda orqadagi sahifa surilmaydi va bosilmaydi,
 * Tab faqat menyu ichida aylanadi, Esc, × yoki tashqarini bosish yopadi, yopilganda fokus tugmaga qaytadi.
 */
export function MobileMenu({ categories, promo, pages, shop }: Props) {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const close = () => dialogRef.current?.close();
  const show = () => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    setExpanded(sectionOf(pathname, categories));
    dialog.showModal();
    setOpen(true);
  };

  // Boshqa sahifaga o'tilganda menyu yopiladi (yangi sahifa o'z joyidan ochiladi — eski scroll qaytarilmaydi)
  const navigated = useRef(false);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog?.open) return;
    navigated.current = true;
    dialog.close();
  }, [pathname]);

  /*
   * Ochiq paytda orqadagi sahifa surilmaydi. `overflow: hidden` iOS Safari'da yetmaydi (panel oxirigacha
   * surilganda yoki brauzer paneli yig'ilganda sahifa baribir suriladi), shuning uchun body joyida qotiriladi
   * va yopilganda o'sha scroll joyiga qaytariladi. Ekran kengayib desktop bo'lsa — menyu yopiladi.
   * body'ga overflow berilmaydi: u scroll konteyner bo'lib qolsa, sticky sarlavha yuqoridan chiqib ketadi.
   * Faqat shu yerda qo'yilgan xususiyatlar qaytariladi — menyu ochiq paytda boshqa kod yozgan inline
   * uslublar (masalan FloatingOffset'ning `--floating-offset`) saqlanib qoladi.
   */
  useEffect(() => {
    if (!open) return;
    const { documentElement: html, body } = document;
    const y = window.scrollY;
    const previousHtml = html.style.overflow;
    const { position, top, left, right } = body.style;
    html.style.overflow = 'hidden';
    Object.assign(body.style, { position: 'fixed', top: `-${y}px`, left: '0', right: '0' });
    const desktop = window.matchMedia(DESKTOP_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) dialogRef.current?.close();
    };
    desktop.addEventListener('change', onChange);
    return () => {
      html.style.overflow = previousHtml;
      Object.assign(body.style, { position, top, left, right });
      desktop.removeEventListener('change', onChange);
      if (!navigated.current) window.scrollTo(0, y);
      navigated.current = false;
    };
  }, [open]);

  const phone = telHref(shop.phone);
  const telegram = telegramUrl(shop.telegram);
  const instagram = instagramUrl(shop.instagram);
  const contactCount = [phone, telegram, instagram].filter(Boolean).length;
  const details = [shop.workingHours, shop.address].filter(Boolean).join(' · ');
  const dialogId = `${id}-menu`;
  const langLabelId = `${id}-lang`;
  const currentOf = (path: string) => navCurrent(pathname, localePath(locale, path));
  const sectionTitle = 'px-4 pb-1.5 text-xs font-semibold tracking-[0.08em] text-muted uppercase';

  return (
    <>
      <button
        type="button"
        aria-label={t('menu.open')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={show}
        className="flex size-11 shrink-0 items-center justify-center rounded-btn-sm text-ink hover:bg-surface"
      >
        <MenuIcon size={24} />
      </button>
      <dialog
        ref={dialogRef}
        id={dialogId}
        aria-label={t('menu.title')}
        onClose={() => setOpen(false)}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-ink backdrop:bg-ink/40"
      >
        <div className="flex h-full">
          <div className="flex h-full w-full max-w-[420px] flex-col bg-white motion-safe:animate-drawer-in">
            <div className="flex h-14 shrink-0 items-center gap-1 border-b border-line-soft pt-[env(safe-area-inset-top)] pr-2 pl-4 box-content">
              <Logo locale={locale} className="flex-1" onClick={close} />
              <button
                type="button"
                onClick={close}
                aria-label={t('menu.close')}
                className="flex size-11 shrink-0 items-center justify-center rounded-btn-sm text-ink hover:bg-surface"
              >
                <CloseIcon size={24} strokeWidth={1.8} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain pb-[calc(24px+env(safe-area-inset-bottom))]">
              {/* Havola bosilsa menyu yopiladi (o'sha sahifaning o'zi bo'lsa ham) */}
              <nav aria-label={t('menu.nav')}>
                <div className="px-4 pt-3">
                  <Link
                    onClick={close}
                    href={localePath(locale, '/search')}
                    className="flex h-11 items-center gap-2.5 rounded-field bg-surface px-3.5 text-body text-muted no-underline hover:text-ink"
                  >
                    <SearchIcon size={18} />
                    {t('header.searchPlaceholder')}
                  </Link>
                </div>

                {promo && (
                  <div className="px-4 pt-3">
                    <Link
                      onClick={close}
                      href={localePath(locale, '/promotions')}
                      aria-current={currentOf('/promotions')}
                      className={cn(
                        'flex min-h-15 items-center gap-3 rounded-card bg-sale-soft py-2.5 pr-3 pl-3.5 text-ink no-underline hover:text-ink',
                        // `ring` — soya: yuqori kontrast rejimida chizilmaydi, o'rniga chegara
                        currentOf('/promotions') && 'ring-2 ring-sale ring-inset forced-colors:border-2',
                      )}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-sale text-white">
                        <PercentIcon size={18} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-base font-bold text-sale-ink">{t('common.promotions')}</span>
                        {promo.names && <span className="truncate text-caption text-muted">{promo.names}</span>}
                      </span>
                      {promo.badge && (
                        <span className="flex h-6 shrink-0 items-center rounded-full bg-sale px-2 text-xs font-bold text-white">
                          {promo.badge}
                        </span>
                      )}
                      <ChevronRightIcon size={18} className="shrink-0 text-sale-ink" />
                    </Link>
                  </div>
                )}

                {categories.length > 0 && (
                  <>
                    <h2 className={cn(sectionTitle, 'pt-[22px]')}>{t('menu.categories')}</h2>
                    <ul>
                      {categories.map((category) => {
                        const isOpen = expanded === category.slug;
                        const panelId = `${id}-${category.slug}`;
                        const current = currentOf(`/catalog/${category.slug}`);
                        // Yig'ilgan bo'limda ham belgi qoladi: ichidagi ochiq kategoriya ko'rinmay turganda bo'limning o'zi aytadi
                        const sectionCurrent =
                          Boolean(current) || category.children.some((child) => currentOf(`/catalog/${child.slug}`));
                        const count = (
                          <span className="shrink-0 text-caption font-medium text-muted">{category.count}</span>
                        );
                        return (
                          <li key={category.slug} className="border-b border-line-soft">
                            {category.children.length > 0 ? (
                              <>
                                <button
                                  type="button"
                                  aria-expanded={isOpen}
                                  aria-controls={panelId}
                                  aria-current={sectionCurrent ? 'true' : undefined}
                                  onClick={() => setExpanded(isOpen ? null : category.slug)}
                                  className={cn(
                                    'flex h-[52px] w-full items-center gap-2.5 px-4 text-left text-base text-ink',
                                    isOpen || sectionCurrent ? 'font-bold' : 'font-medium',
                                    sectionCurrent && currentClass,
                                  )}
                                >
                                  <span className="min-w-0 flex-1 truncate">{category.name}</span>
                                  {count}
                                  <ChevronDownIcon
                                    size={18}
                                    className={cn('shrink-0 transition-transform duration-150', isOpen && 'rotate-180')}
                                  />
                                </button>
                                <ul id={panelId} hidden={!isOpen} className="pb-2 pl-4">
                                  <li>
                                    <Link
                                      onClick={close}
                                      href={localePath(locale, `/catalog/${category.slug}`)}
                                      aria-current={current}
                                      className={cn(
                                        'flex h-11 items-center justify-between gap-3 border-l-2 border-line-soft pr-4 pl-3.5 text-[15px] font-semibold text-ink no-underline hover:text-brand',
                                        // Yuqori kontrast rejimida rang farqi yo'qoladi — chiziq qalinroq
                                        current && 'border-brand text-brand forced-colors:border-l-4',
                                      )}
                                    >
                                      {t('menu.all')}
                                      {count}
                                    </Link>
                                  </li>
                                  {category.children.map((child) => (
                                    <li key={child.slug}>
                                      <Link
                                        onClick={close}
                                        href={localePath(locale, `/catalog/${child.slug}`)}
                                        aria-current={currentOf(`/catalog/${child.slug}`)}
                                        className={cn(
                                          'flex h-11 items-center justify-between gap-3 border-l-2 border-line-soft pr-4 pl-3.5 text-[15px] text-ink no-underline hover:text-brand',
                                          currentOf(`/catalog/${child.slug}`) &&
                                            'border-brand font-semibold text-brand',
                                        )}
                                      >
                                        <span className="min-w-0 truncate">{child.name}</span>
                                        <span className="shrink-0 text-caption text-muted">{child.count}</span>
                                      </Link>
                                    </li>
                                  ))}
                                </ul>
                              </>
                            ) : (
                              <Link
                                onClick={close}
                                href={localePath(locale, `/catalog/${category.slug}`)}
                                aria-current={current}
                                className={cn(
                                  'flex h-[52px] items-center gap-2.5 px-4 text-base font-medium text-ink no-underline hover:text-brand',
                                  current && `font-bold ${currentClass}`,
                                )}
                              >
                                <span className="min-w-0 flex-1 truncate">{category.name}</span>
                                {count}
                                <ChevronRightIcon size={18} className="shrink-0" />
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}

                {pages.length > 0 && (
                  <>
                    <h2 className={cn(sectionTitle, 'pt-6')}>{t('menu.forBuyers')}</h2>
                    <ul className="px-4">
                      {pages.map((page) => (
                        <li key={page.slug} className="border-b border-divider-soft last:border-b-0">
                          <Link
                            onClick={close}
                            href={localePath(locale, `/page/${page.slug}`)}
                            aria-current={currentOf(`/page/${page.slug}`)}
                            className={cn(
                              'flex min-h-11 items-center py-2 text-[15px] text-ink no-underline hover:text-brand',
                              currentOf(`/page/${page.slug}`) && 'font-semibold text-brand',
                            )}
                          >
                            {page.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </nav>

              <section className="flex flex-col gap-2 px-4 pt-[22px]">
                <h2 id={langLabelId} className="text-xs font-semibold tracking-[0.08em] text-muted uppercase">
                  {t('common.language')}
                </h2>
                <LanguageSwitcher variant="grid" labelledBy={langLabelId} onNavigate={close} />
              </section>

              {(contactCount > 0 || details) && (
                <section className="mx-4 mt-5 flex flex-col gap-3 rounded-[16px] bg-surface p-4">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-caption text-muted">
                      {shop.phone ? t('menu.callUs') : t('footer.contacts')}
                    </span>
                    {shop.phone && (
                      <span className="font-display text-xl leading-[26px] font-extrabold">
                        {formatPhone(shop.phone)}
                      </span>
                    )}
                    {details && <span className="text-caption text-muted">{details}</span>}
                  </div>
                  {contactCount > 0 && (
                    <div
                      className={cn(
                        'grid gap-2',
                        contactCols[contactCount],
                        // Uchta tugma 390 px dan tor ekranda ikonka bilan sig'maydi («Позвонить») — faqat matn.
                        // 390 px da (maket) ikonka bilan: tugma 103 px, ichki chet 4 px — «Позвонить» (≈ 73 px) to'liq
                        contactCount === 3 && 'max-[389px]:[&>a>svg]:hidden',
                      )}
                    >
                      {phone && (
                        <ContactLink href={phone} className={contactButton('primary')}>
                          <PhoneIcon size={16} />
                          <span className="min-w-0 truncate">{t('contact.call')}</span>
                        </ContactLink>
                      )}
                      {telegram && (
                        <ContactLink href={telegram} className={contactButton('outline')}>
                          <TelegramIcon size={16} />
                          <span className="min-w-0 truncate">Telegram</span>
                        </ContactLink>
                      )}
                      {instagram && (
                        <a
                          href={instagram}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={contactButton('outline')}
                        >
                          <InstagramIcon size={16} />
                          <span className="min-w-0 truncate">Instagram</span>
                        </a>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
          {/* Panel yonidagi qorong'i joy: bosilsa yopiladi (klaviaturada — Esc yoki ×) */}
          <button
            type="button"
            tabIndex={-1}
            aria-label={t('menu.close')}
            onClick={close}
            className="min-w-0 flex-1 cursor-default"
          />
        </div>
      </dialog>
    </>
  );
}

/** Aloqa tugmasi: uchtasi bir qatorda (maket — 390 px), shuning uchun ichki chet 4 px — matnga ko'proq joy */
function contactButton(variant: 'primary' | 'outline') {
  return cn(
    'flex h-11 min-w-0 items-center justify-center gap-1 rounded-btn-sm px-1 text-[13px] font-semibold no-underline [&>svg]:shrink-0',
    variant === 'primary'
      ? 'bg-brand text-white hover:bg-ink hover:text-white'
      : 'border border-field bg-white text-ink hover:bg-line-soft hover:text-ink',
  );
}
