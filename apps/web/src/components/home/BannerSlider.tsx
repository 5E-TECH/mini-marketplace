'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import type { HomeBanner, SiteImage } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { isLightColor, parseColor } from '@/lib/color';
import { resolveSiteLink } from '@/lib/site-link';

/** Desktop rasmi shu kenglikdan (md); kichik ekranda — mobil rasm */
const DESKTOP_MEDIA = '(min-width: 900px)';
/** Tugma bosilgach silliq surilish paytida nuqtalar oraliq bannerga sakramaydi */
const SCROLL_LOCK_MS = 600;
/**
 * Rasm kartochkasi: mobil — 116 px eni, 184 px bo'yi (`h-56` − `p-5`×2); desktop — ≤ 596 px eni, 420 px bo'yi.
 * Bo'yi qat'iy: admindagi qirqish ramkasi (apps/admin `SITE_IMAGE_BOX`) shu o'lchamlar bilan hisoblanadi.
 */
const MOBILE_BOX = { width: 116, height: 184 };
const DESKTOP_BOX = { width: 596, height: 420 };

type BannerStyle = CSSProperties & { '--banner-bg': string };

/** Hozir qaysi banner ko'rinib turibdi: chap cheti surilish joyiga eng yaqini */
function nearestSlide(track: HTMLElement): number {
  const slides = Array.from(track.children) as HTMLElement[];
  const origin = slides[0]?.offsetLeft ?? 0;
  let best = 0;
  let bestDistance = Infinity;
  slides.forEach((slide, index) => {
    const distance = Math.abs(slide.offsetLeft - origin - track.scrollLeft);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/**
 * `sizes` — rasm chiziladigan haqiqiy en. Kartochka tor va baland, rasm `object-cover`: bo'yi bo'yicha to'ldiriladi,
 * ya'ni kartochka enidan kengroq chiziladi (1440×560 rasm 116×184 kartochkada ~474 px, 596×420 da ~1080 px).
 * Kartochka eni bilan hisoblansa brauzer juda kichik nusxani olib cho'zardi — rasm xira.
 * O'lchami noma'lum bo'lsa — kartochka eni.
 */
function coverSizes(image: Pick<SiteImage, 'width' | 'height'>, box: { width: number; height: number }): string {
  if (!image.width || !image.height) return `${box.width}px`;
  return `${Math.max(box.width, Math.ceil((box.height * image.width) / image.height))}px`;
}

/** Asl rasm — eng katta nomzod (750 px mobil rasmda faqat 400w nusxa bor: 3x ekranda yetmaydi) */
function withOriginal(srcset: string, image: Pick<SiteImage, 'url' | 'width'>): string {
  return image.width ? `${srcset}, ${image.url} ${image.width}w` : srcset;
}

/**
 * Banner rasmi: desktop (≥ 900 px) va mobil rasm alohida, AVIF/WebP bo'lsa — o'sha.
 * Mobil rasm bo'lmasa — desktop rasmi. Birinchi banner darhol va yuqori ustuvorlik bilan yuklanadi: desktopda u
 * sahifaning asosiy rasmi (LCP); mobilda LCP birinchi mahsulotlar qatori bo'lishi mumkin (u ham darhol yuklanadi).
 * `alt` bo'sh: banner nomi havola matnida bor.
 */
function BannerPicture({ banner, first }: { banner: HomeBanner; first: boolean }) {
  const { desktop } = banner.image;
  const mobile = banner.image.mobile ?? desktop;
  const desktopSizes = coverSizes(desktop, DESKTOP_BOX);
  const mobileSizes = coverSizes(mobile, MOBILE_BOX);
  return (
    <picture>
      {desktop.sources.map((source) => (
        <source
          key={`desktop-${source.srcset}`}
          media={DESKTOP_MEDIA}
          type={source.type}
          srcSet={withOriginal(source.srcset, desktop)}
          sizes={desktopSizes}
        />
      ))}
      <source media={DESKTOP_MEDIA} srcSet={desktop.url} />
      {mobile.sources.map((source) => (
        <source
          key={`mobile-${source.srcset}`}
          type={source.type}
          srcSet={withOriginal(source.srcset, mobile)}
          sizes={mobileSizes}
        />
      ))}
      {/* next/image <picture> va alohida mobil/desktop rasmni bilmaydi — oddiy <img> */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={mobile.url}
        alt=""
        width={mobile.width ?? undefined}
        height={mobile.height ?? undefined}
        loading={first ? 'eager' : 'lazy'}
        fetchPriority={first ? 'high' : undefined}
        decoding="async"
        className="absolute inset-0 size-full object-cover"
      />
    </picture>
  );
}

/**
 * Bitta banner. Mobil: bitta rangli kartochka (chapda nom va tugma, o'ngda rasm).
 * Desktop: ikki kartochka yonma-yon — rangli matn kartochkasi va rasm.
 * Havola bo'lsa butun banner bosiladi: sayt yo'li til bilan, `https://` — yangi oynada; yo'q bo'lsa — bosilmaydi.
 * Fon — admin tanlagan rang (yo'q bo'lsa brend rangi); och fonda matn to'q, to'q fonda oq.
 */
function BannerSlide({ banner, first }: { banner: HomeBanner; first: boolean }) {
  const locale = useLocale();
  const color = parseColor(banner.backgroundColor);
  const light = isLightColor(color);
  const link = resolveSiteLink(banner.path);
  const style: BannerStyle = { '--banner-bg': color ?? 'var(--color-brand)' };
  const className = cn(
    // Bo'yi qat'iy (mobil 224, desktop 420 px): uzun nom slayderni cho'zmaydi — boshqa bannerlar ostida bo'sh joy
    // qolmaydi va rasm admin ko'rsatgan ramkadan ko'p qirqilmaydi
    'flex h-56 gap-3 rounded-panel bg-(--banner-bg) p-5 no-underline',
    'md:grid md:h-[420px] md:grid-cols-2 md:gap-6 md:rounded-3xl md:bg-transparent md:p-0',
    light ? 'text-ink hover:text-ink' : 'text-white hover:text-white',
  );

  const content: ReactNode = (
    <>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-hidden md:gap-[18px] md:rounded-3xl md:bg-(--banner-bg) md:p-12">
        {/*
          Nom (admin — 150 belgigacha) kartochkaga sig'adigan qatorlar bilan kesiladi (…): mobil 4 × 28–30 px,
          900–1199 px 5 × 44 px, kattaroq ekranda 4 × 54 px — tugma bilan birga 184 / 324 px ichida
        */}
        <h2
          className={cn(
            'line-clamp-4 font-display text-[22px] leading-7 font-extrabold break-words md:line-clamp-5 lg:line-clamp-4',
            // Uzbekcha nom 380 px dan kichik ekranda sig'ishi uchun kichikroq (ruscha har doim 22/28)
            locale === 'uz' && 'min-[380px]:text-2xl min-[380px]:leading-[30px]',
            'md:text-4xl md:leading-[44px] md:tracking-[-0.02em] lg:text-[46px] lg:leading-[54px]',
          )}
        >
          {banner.title}
        </h2>
        {link && banner.buttonText && (
          <span
            className={cn(
              'mt-auto inline-flex h-11 max-w-full items-center gap-1.5 self-start rounded-full px-[18px] text-sm font-semibold whitespace-nowrap',
              'md:h-[52px] md:px-6 md:text-base',
              light ? 'bg-brand text-white' : 'bg-white text-(--banner-bg)',
            )}
          >
            <span className="truncate">{banner.buttonText}</span>
            {/* 380 px dan tor ekranda strelkasiz: ruscha «Смотреть акцию» to'liq sig'adi; desktop maketida strelka yo'q */}
            <ChevronRightIcon size={16} className="hidden shrink-0 min-[380px]:block md:hidden" />
          </span>
        )}
      </div>
      <div
        className={cn(
          'relative w-[100px] shrink-0 overflow-hidden rounded-card min-[380px]:w-[116px]',
          'md:w-auto md:rounded-3xl md:bg-placeholder',
          light ? 'bg-ink/5' : 'bg-white/10',
        )}
      >
        <BannerPicture banner={banner} first={first} />
      </div>
    </>
  );

  if (link?.external) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer" className={className} style={style}>
        {content}
      </a>
    );
  }
  if (link) {
    return (
      <Link href={localePath(locale, link.path)} className={className} style={style}>
        {content}
      </Link>
    );
  }
  return (
    <div className={className} style={style}>
      {content}
    </div>
  );
}

/** ‹ › faqat desktopda (maket); mobilda bannerni nuqtalar va barmoq bilan almashtiriladi */
const arrowClass =
  'hidden size-11 shrink-0 items-center justify-center rounded-full bg-surface text-ink transition-colors duration-150 hover:bg-line-soft md:inline-flex';

/**
 * Bosh sahifa banner slayderi. Barmoq bilan suriladi (CSS scroll-snap, bitta surishda bitta banner),
 * desktopda ‹ › tugmalari, ostida nuqtalar (har biri — tugma). Oxirgisidan keyin birinchisiga qaytadi.
 * O'zi aylanmaydi. Banner bitta bo'lsa — tugma va nuqtalar yo'q; bannerlar bo'lmasa bu komponent chiqmaydi.
 */
export function BannerSlider({ banners }: { banners: HomeBanner[] }) {
  const t = useT();
  const trackId = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  const lockUntil = useRef(0);
  const [active, setActive] = useState(0);
  const count = banners.length;

  // Surilganda faol nuqta banner joyiga qarab yangilanadi (kadrga bir marta)
  useEffect(() => {
    const track = trackRef.current;
    if (!track || count < 2) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (Date.now() < lockUntil.current) return;
      setActive(nearestSlide(track));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      track.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [count]);

  const go = (index: number) => {
    const track = trackRef.current;
    const target = (index + count) % count;
    const slide = track?.children[target] as HTMLElement | undefined;
    const first = track?.children[0] as HTMLElement | undefined;
    if (!track || !slide || !first) return;
    lockUntil.current = Date.now() + SCROLL_LOCK_MS;
    setActive(target);
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({ left: slide.offsetLeft - first.offsetLeft, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  return (
    // -mt-2: mobilda `main` ning 12 px yuqori chetidan 8 px qaytariladi — banner qidiruv qatoridan 12 px pastda (maket)
    <section aria-roledescription="carousel" aria-label={t('home.banners')} className="-mt-2 px-4 md:mt-0 md:px-0">
      {/* p-1/-m-1: fokus chizig'i surish maydoni chetida kesilmaydi */}
      <div
        id={trackId}
        ref={trackRef}
        className="relative -m-1 flex snap-x snap-mandatory scroll-px-1 gap-4 overflow-x-auto p-1 scrollbar-none"
      >
        {banners.map((banner, index) => (
          <div
            key={banner.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} / ${count}`}
            className="w-full shrink-0 snap-start snap-always"
          >
            <BannerSlide banner={banner} first={index === 0} />
          </div>
        ))}
      </div>

      {count > 1 && (
        <div className="flex items-center justify-center gap-4 pt-2.5 md:pt-4">
          <button
            type="button"
            aria-controls={trackId}
            aria-label={t('home.prevBanner')}
            onClick={() => go(active - 1)}
            className={arrowClass}
          >
            <ChevronLeftIcon size={22} />
          </button>
          {/*
            Nuqta ko'rinishi 6×6 (faoli 18×6) — mobilda yagona tugmalar, shuning uchun bosish maydoni 44 px baland va
            24 px (faoli 36 px) eni: yonma-yon, ustma-ust tushmaydi (WCAG 2.5.8 — kamida 24×24). Shu sabab nuqtalar
            oralig'i maketdagi 6 px emas, 18 px (`hit-area` +8 px — 14 px bo'lardi).
            Mobilda maydon yuqorida banner chetigacha (10 px), pastda keyingi bo'lim oralig'iga (28 px) cho'ziladi,
            desktopda ‹ › bilan bir qatorda (19 px + 19 px). Manfiy chet qator balandligini 6 px da qoldiradi.
          */}
          <div className="flex items-center">
            {banners.map((banner, index) => (
              <button
                key={banner.id}
                type="button"
                aria-controls={trackId}
                aria-label={t('home.goToBanner', { n: index + 1 })}
                aria-current={index === active ? 'true' : undefined}
                onClick={() => go(index)}
                className="group relative -mt-2.5 -mb-7 flex px-[9px] pt-2.5 pb-7 outline-none md:-my-[19px] md:py-[19px]"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'block h-1.5 rounded-[3px] transition-[width,background-color] duration-200',
                    'group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-brand',
                    index === active ? 'w-[18px] bg-brand' : 'w-1.5 bg-field group-hover:bg-muted',
                  )}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-controls={trackId}
            aria-label={t('home.nextBanner')}
            onClick={() => go(active + 1)}
            className={arrowClass}
          >
            <ChevronRightIcon size={22} />
          </button>
        </div>
      )}
    </section>
  );
}
