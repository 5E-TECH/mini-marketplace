'use client';

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { RefreshOnExpiry } from '@/components/home/RefreshOnExpiry';
import { Button } from '@/components/ui/Button';
import { Toast, ToastRetryButton } from '@/components/ui/Notice';
import { ProductCard } from '@/components/ui/ProductCard';
import { useLocale, useT } from '@/i18n/provider';
import type { CatalogQuery, ProductCardData } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { browserFetchList } from '@/lib/catalog/browser';
import { LEAVING_EVENT } from '@/lib/navigation/leaving';
import { appendUnique, loadCatalogMore } from '@/lib/catalog/load';
import {
  CATALOG_PAGE_SIZE,
  catalogHref,
  catalogSearch,
  parseCatalogParams,
  type CatalogFilters,
} from '@/lib/catalog/params';
import { formatNumber } from '@/lib/format';
import { useRetryOnReconnect } from '@/lib/network/retry';
import { nextExpiry } from '@/lib/sale';
import { useCatalog } from './CatalogContext';

/** Mahsulotga o'tishdan oldingi scroll joyi — shu tarix yozuvida saqlanadi (TC6: «Orqaga» — o'sha joyga) */
export const SCROLL_HISTORY_KEY = 'nafisCatalogScroll';

/** Mobil — 2 ustun, 600+ — 3, desktop — o'ng ustun eniga qarab (≥ 230 px kartochka) */
const SIZES = '(min-width: 1200px) 300px, (min-width: 900px) 30vw, (min-width: 600px) 33vw, 50vw';
/** Mobil ekranda birinchi ko'rinadigan 2 ta rasm darhol yuklanadi (LCP) */
const EAGER_CARDS = 2;
/**
 * Ro'yxat oxiriga shuncha qolganda keyingi sahifa o'zi so'raladi (taxminan 2 qator kartochka) — foydalanuvchi
 * oxiriga yetguncha yangilari chizilib bo'ladi
 */
const AUTOLOAD_MARGIN = '0px 0px 800px 0px';

const subscribeNothing = () => () => {};
/**
 * Ro'yxat oxirini kuzata olamizmi (IntersectionObserver — iOS 12.2+, hamma zamonaviy brauzerlar). Serverda — ha
 * deb chiziladi (tugma birinchi kadrda chaqnab yo'qolmaydi); juda eski brauzerda gidratsiyadan keyin tugma chiqadi
 */
const useCanObserve = () =>
  useSyncExternalStore(
    subscribeNothing,
    () => typeof IntersectionObserver === 'function',
    () => true,
  );

/**
 * Katalogdan boshqa ro'yxat (qidiruv natijalari, FE-05): kartochkalar va URL'dagi `?page=` havolasi shu yerdan.
 * Berilsa `query` va `filters` ishlatilmaydi, filtr oynasi uchun «Orqaga» tuzatishi ham o'chadi.
 */
export interface ProductGridSource {
  /** Tartiblangan ro'yxatdan `[offset, offset + limit)` va jami son */
  load: (offset: number, limit: number, signal: AbortSignal) => Promise<{ items: ProductCardData[]; total: number }>;
  /** `pages` sahifa yuklangan ro'yxat havolasi */
  href: (pages: number) => string;
}

export interface ProductGridProps {
  /** API so'rovi (`page`/`pageSize`siz) — «Yana yuklash» shu bilan keyingi sahifani oladi */
  query: CatalogQuery;
  /** Sahifa yo'li va filtrlar — URL'dagi `page` ni yangilash uchun */
  path: string;
  filters: CatalogFilters;
  initialItems: ProductCardData[];
  total: number;
  /** Server shuncha sahifani chizdi (URL'dagi `page`) */
  initialPages: number;
  /** Server chizgan vaqt (epoch ms) — chegirma muddati tugaganda yangilash uchun */
  renderedAt: number;
  /** Katalogdan boshqa ro'yxat (FE-05 qidiruv) */
  source?: ProductGridSource;
  /**
   * Birinchi 2 ta rasm darhol yuklansin (sahifaning asosiy ro'yxati — standart). Bosh sahifada yuqorida boshqa
   * mahsulotlar bloki bo'lsa — `false`
   */
  eager?: boolean;
}

type LoadState = { status: 'idle' | 'loading' } | { status: 'error'; offline: boolean };
/** `cancelled` — javob kelguncha foydalanuvchi boshqa joyga o'tdi yoki filtrni o'zgartirdi */
type FetchResult = 'done' | 'error' | 'cancelled';

const currentUrl = () => `${window.location.pathname}${window.location.search}`;
/** Oddiy bosish (Ctrl/Cmd/Shift/o'rta tugma — yangi oyna yoki tab, sahifa joyida qoladi) */
const isPlainClick = (event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * Joriy tarix yozuvidagi bizning kalitlar (masalan filtr oynasi belgisi), Next'ning ichki kalitlarisiz: ular
 * bo'lmasa Next yozuvni o'zi to'ldiradi va yangi URL'ni biladi (`__NA` bilan esa routerni chetlab o'tadi).
 */
function customHistoryState(): Record<string, unknown> {
  const {
    __NA: _na,
    _N: _pages,
    __PRIVATE_NEXTJS_INTERNALS_TREE: _tree,
    ...custom
  } = (window.history.state ?? {}) as Record<string, unknown>;
  return custom;
}

/**
 * Havola shu ilovaning boshqa sahifasiga olib boradi (Next o'tishi boshlanadi). `tel:`, `mailto:`, boshqa sayt va
 * shu sahifadagi `#` havolalar — yo'q.
 */
function navigatesInApp(link: Element): boolean {
  const href = link.getAttribute('href') ?? '';
  if (link.hasAttribute('download') || href.startsWith('#')) return false;
  let url: URL;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return false;
  }
  if (url.origin !== window.location.origin) return false;
  const here = url.pathname === window.location.pathname && url.search === window.location.search;
  return !(here && url.hash !== '');
}

function readSavedScroll(): number | null {
  const value = (window.history.state as Record<string, unknown> | null)?.[SCROLL_HISTORY_KEY];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Mahsulotlar to'ri va cheksiz ro'yxat. Birinchi sahifalar serverda chiziladi; pastga surilib ro'yxat oxiriga
 * yaqinlashganda (tugmasiz — `AUTOLOAD_MARGIN`) hali ko'rsatilmagan keyingi 12 tasi brauzerdan o'zi olinadi.
 * Ekran katta bo'lib oxiri yana ko'rinib tursa — keyingisi ham. IntersectionObserver yo'q juda eski brauzerda —
 * avvalgidek «Yana yuklash» tugmasi. Ko'rsatilganlar API ga `exclude` bilan boradi (ommabop tartib buyurtmalar
 * bilan o'zgarsa ham mahsulot tushib qolmaydi; 500 tadan ko'p ko'rsatilgach — oddiy sahifalash), takrorlar
 * (id bo'yicha) qo'shilmaydi, son «28 tadan 24 tasi».
 * Yuklangan sahifalar soni URL'ga yoziladi (`?page=2`): havolani ulashsa yoki sahifani yangilasa — o'sha
 * ro'yxat. Internet uzilsa — xabar va «Qayta urinish», yuklangan kartochkalar joyida qoladi.
 *
 * Mahsulotga kirib «Orqaga» qaytilganda (TC6) ro'yxat va scroll joyi tiklanadi: bosish paytidagi scroll
 * tarix yozuviga yoziladi; Next keshidagi ro'yxat URL'dagidan qisqa bo'lsa — yetishmagan sahifalar olinadi.
 */
export function ProductGrid({
  query,
  path,
  filters,
  initialItems,
  total: initialTotal,
  initialPages,
  renderedAt,
  source,
  eager = true,
}: ProductGridProps) {
  const t = useT();
  const locale = useLocale();
  const { navigationCount, isPending } = useCatalog();
  const canObserve = useCanObserve();
  /** Ro'yxat oxiri belgisi: ekranga yaqinlashsa — keyingi sahifa */
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState(initialItems);
  /** Ko'rsatilgan kartochkalar — so'rov yuborilayotgan paytdagisi («Yana yuklash» ularni API dan chiqaradi) */
  const shownRef = useRef(initialItems);
  useEffect(() => {
    shownRef.current = items;
  }, [items]);
  const [total, setTotal] = useState(initialTotal);
  const [pages, setPages] = useState(initialPages);
  const [load, setLoad] = useState<LoadState>({ status: 'idle' });
  /** API yangi kartochka bermadi (ro'yxat oxiri) — «Yana yuklash» yashiriladi */
  const [exhausted, setExhausted] = useState(false);
  /**
   * Katalogda «Yana yuklash» javobidan: hali ko'rsatilmagan, filtrga mos mahsulotlar soni (`exclude` bilan).
   * `null` — noma'lum: server chizgan ro'yxat, qidiruv yoki 500 dan ko'p ko'rsatilgan (oddiy sahifalash)
   */
  const [remaining, setRemaining] = useState<number | null>(null);
  const busy = useRef(false);
  /** Sahifadagi havola bosilgan sari oshadi: javob kelguncha boshqa sahifaga o'tilgan bo'lishi mumkin */
  const linkClicks = useRef(0);
  /**
   * Avtomatik yuklash to'xtatildi: sahifadan ketish boshlandi (ilova ichidagi havola bosildi, qidiruv yuborildi —
   * `announceLeaving`, filtr yoki saralash o'zgardi) yoki javob tashlandi. Yuklanayotgan javob ham tashlanadi. Next o'tishi server javobini kutib turganda boshlangan
   * yangi so'rov `history.replaceState` bilan o'sha o'tishni bekor qilib yuborardi (bosilgan mahsulot ochilmasdi).
   * Davomi — «Yana yuklash» tugmasi bilan (sahifa almashsa — ro'yxat baribir qayta yaratiladi)
   */
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const pause = useCallback(() => {
    pausedRef.current = true;
    setPaused(true);
  }, []);
  /** Ro'yxat chizilgandagi (yoki qo'lda davom ettirilgandagi) katalog navigatsiyalari soni */
  const navigationsSeen = useRef<number | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  /**
   * «Yana yuklash» / «Qayta urinish» klaviatura bilan bosilgan: tugma yo'qolsa (oxirgi sahifa, xato, qayta
   * urinish o'tdi) fokus `<body>` ga tushmasin — `index` — birinchi yangi kartochka
   */
  const focusAfterLoad = useRef<{ index: number } | null>(null);

  /**
   * `fromPage` dan keyingi `count` sahifa (holat faqat javobdan keyin o'zgaradi). Javob kelguncha foydalanuvchi
   * havolani bosgan, filtrni o'zgartirgan yoki «Orqaga» qilgan bo'lsa — javob tashlanadi: URL'ga eski
   * `?page=` yozilmaydi va boshlangan navigatsiya to'xtatilmaydi.
   */
  const fetchPages = useCallback(
    async (fromPage: number, count: number): Promise<FetchResult> => {
      if (busy.current) return 'cancelled';
      busy.current = true;
      const controller = new AbortController();
      inFlight.current = controller;
      const started = { url: currentUrl(), navigations: navigationCount(), clicks: linkClicks.current };
      const stale = () =>
        controller.signal.aborted ||
        pausedRef.current ||
        navigationCount() !== started.navigations ||
        linkClicks.current !== started.clicks ||
        currentUrl() !== started.url;
      try {
        const slice: { items: ProductCardData[]; total: number; remaining?: number } = source
          ? await source.load(fromPage * CATALOG_PAGE_SIZE, count * CATALOG_PAGE_SIZE, controller.signal)
          : await loadCatalogMore(
              browserFetchList(locale, controller.signal),
              query,
              shownRef.current.map((item) => item.id),
              fromPage * CATALOG_PAGE_SIZE,
              count * CATALOG_PAGE_SIZE,
            );
        if (stale()) {
          setLoad({ status: 'idle' });
          pause();
          return 'cancelled';
        }
        const loaded = fromPage + count;
        setItems((current) => appendUnique(current, slice.items));
        setTotal(slice.total);
        setRemaining(slice.remaining ?? null);
        setPages(loaded);
        if (slice.items.length === 0) setExhausted(true);
        setLoad({ status: 'idle' });
        // Next yangi URL'ni biladi (router.refresh shu sahifani oladi); javob filtr oynasi ochiq turganda kelsa —
        // oynaning tarix belgisi saqlanadi (× / «Orqaga» bitta bosishda yopadi)
        window.history.replaceState(
          customHistoryState(),
          '',
          source ? source.href(loaded) : catalogHref(path, filters, loaded),
        );
        return 'done';
      } catch {
        if (stale()) {
          setLoad({ status: 'idle' });
          pause();
          return 'cancelled';
        }
        setLoad({ status: 'error', offline: typeof navigator !== 'undefined' && navigator.onLine === false });
        return 'error';
      } finally {
        busy.current = false;
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [locale, query, path, filters, navigationCount, source, pause],
  );

  // Sahifadan chiqilsa — so'rov to'xtatiladi. Boshqa sahifaga o'tish boshlansa (ilova ichidagi havola, qidiruv —
  // `announceLeaving`) — kech kelgan javob tashlanadi va avtomatik yuklash to'xtaydi. Telefon, `#`, boshqa sayt
  // havolalari — yo'q (ular Next o'tishi emas)
  useEffect(() => {
    navigationsSeen.current ??= navigationCount();
    const onClick = (event: globalThis.MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!link || !isPlainClick(event) || link.getAttribute('target') || !navigatesInApp(link)) return;
      linkClicks.current += 1;
      pause();
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener(LEAVING_EVENT, pause);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener(LEAVING_EVENT, pause);
      inFlight.current?.abort();
    };
  }, [navigationCount, pause]);

  const loadMore = () => {
    if (busy.current) return;
    const focused = document.activeElement;
    focusAfterLoad.current =
      focused && controlsRef.current?.contains(focused) ? { index: listRef.current?.children.length ?? 0 } : null;
    setLoad({ status: 'loading' });
    void fetchPages(pages, 1);
  };

  /** «Yana yuklash» bosildi: avtomatik yuklash ham qayta yoqiladi */
  const loadMoreByHand = () => {
    // Filtr yoki saralash javobi kutilyapti — ro'yxat baribir almashadi (tugma bu paytda ko'rinmaydi)
    if (isPending) return;
    pausedRef.current = false;
    setPaused(false);
    navigationsSeen.current = navigationCount();
    loadMore();
  };

  // Javobdan keyin: bosilgan tugma yo'qolgan bo'lsa — xatoda «Qayta urinish», ro'yxat davom etsa «Yana yuklash»,
  // tugagan bo'lsa birinchi yangi kartochka (yo'q bo'lsa — «N tadan M tasi»). Fokus boshqa joyda — tegilmaydi.
  // Layout effekt: javobni chizgan commit ichida, brauzer chizishidan oldin — fokus <body> da qolgan kadr bo'lmaydi
  // (oddiy `useEffect` keyingi vazifada, chizishdan keyin ishlaydi)
  useLayoutEffect(() => {
    const request = focusAfterLoad.current;
    if (!request || load.status === 'loading') return;
    focusAfterLoad.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const control = controlsRef.current?.querySelector<HTMLElement>('button');
    const card = listRef.current?.children[request.index]?.querySelector<HTMLElement>('a[href]');
    (control ?? card ?? controlsRef.current?.querySelector<HTMLElement>('[data-shown]'))?.focus();
  }, [load, items]);

  // Filtr oynasi «Yana yuklash» javobidan keyin yopilsa, tarix oyna ochilishidan oldingi yozuvga (`page`siz)
  // qaytadi, ro'yxat esa joyida — URL'dagi `page` yuklanganiga tenglashtiriladi (yangilash o'sha ro'yxatni beradi)
  useEffect(() => {
    if (source) return;
    const onPopState = () => {
      if (window.location.pathname !== path) return;
      const current = parseCatalogParams(new URLSearchParams(window.location.search));
      if (current.page >= pages || catalogSearch(current.filters) !== catalogSearch(filters)) return;
      window.history.replaceState(customHistoryState(), '', catalogHref(path, filters, pages));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [path, filters, pages, source]);

  // «Orqaga» qaytilganda: yetishmagan sahifalar va scroll joyi. Faqat birinchi chizilganda — ro'yxat (filtr,
  // server yangilanishi) o'zgarsa komponent kalit bilan qayta yaratiladi
  const onMount = useEffectEvent(() => {
    const saved = readSavedScroll();
    if (saved !== null) {
      const state = { ...(window.history.state as Record<string, unknown>) };
      delete state[SCROLL_HISTORY_KEY];
      window.history.replaceState(state, '');
    }
    const restore = () => {
      if (saved !== null) window.scrollTo(0, saved);
    };
    const wanted = parseCatalogParams(new URLSearchParams(window.location.search)).page;
    const reachable = Math.ceil(initialTotal / CATALOG_PAGE_SIZE);
    const missing = Math.min(wanted, reachable) - initialPages;
    // Yangi kartochkalar chizilishini kutib (keyingi kadr) — keyin scroll (boshqa joyga o'tilgan bo'lsa — yo'q)
    if (missing > 0)
      void fetchPages(initialPages, missing).then((result) => {
        if (result !== 'cancelled') window.requestAnimationFrame(restore);
      });
    else restore();
  });
  useEffect(() => {
    // Birinchi chizilgandan keyingi kadrda: scroll joyi ro'yxat chizilgach tiklanadi
    const frame = window.requestAnimationFrame(onMount);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  /** Mahsulotga o'tishdan oldin scroll joyi shu tarix yozuviga yoziladi */
  const rememberScroll = (event: MouseEvent<HTMLUListElement>) => {
    if (!isPlainClick(event) || !(event.target as HTMLElement).closest('a[href]')) return;
    window.history.replaceState(
      { ...(window.history.state as Record<string, unknown> | null), [SCROLL_HISTORY_KEY]: window.scrollY },
      '',
    );
  };

  // Internet qaytsa (yoki oflayn xabaridagi «Qayta urinish») — xato bergan sahifa o'zi qayta so'raladi
  useRetryOnReconnect(load.status === 'error', loadMore);

  const shown = items.length;
  // Katalogda «Yana yuklash» dan keyin — ko'rsatilmaganlar soni bo'yicha: ko'rsatilgan mahsulot filtrdan chiqsa
  // («Faqat mavjudlar» da oxirgisi sotildi) ham qolganlari yuklanadi. Aks holda (server chizgan ro'yxat, qidiruv,
  // 500 dan ko'p ko'rsatilgan) — sahifalar jami sondan oshmaguncha (tugma oxir-oqibat yo'qoladi)
  const hasMore =
    !exhausted && (remaining !== null ? remaining > 0 : shown < total && pages * CATALOG_PAGE_SIZE < total);
  // Ko'rsatilgan mahsulot filtrdan chiqqan bo'lsa ham son oxirida «25 tadan 25 tasi» (ko'rsatilgan + qolgan)
  const listTotal = remaining !== null ? Math.max(total, shown + remaining) : total;
  const progress = listTotal > 0 ? Math.min(100, (shown / listTotal) * 100) : 0;
  const loading = load.status === 'loading';
  /** Tugma bilan: brauzerda IntersectionObserver yo'q yoki avtomatik yuklash to'xtatilgan */
  const manual = !canObserve || paused;

  // Ro'yxat oxiri ekranga yaqinlashdi: keyingi sahifa (xatodan keyin — faqat «Qayta urinish» yoki internet
  // qaytganda, o'zi qayta-qayta so'ramaydi; «Orqaga» tiklanishi ketayotgan bo'lsa — `busy`)
  const onNearEnd = useEffectEvent(() => {
    if (pausedRef.current) return;
    // Filtr yoki saralash o'zgardi (server javobi kutilyapti) — yangi ro'yxat kelguncha so'ralmaydi
    if (navigationsSeen.current !== null && navigationCount() !== navigationsSeen.current) {
      pause();
      return;
    }
    if (hasMore && load.status === 'idle') loadMore();
  });
  // Kuzatuvchi har yangi sahifadan keyin (kartochkalar o'zgarsa) qayta ulanadi: ulanganda u joriy holatni darhol
  // aytadi — oxiri hali ham ko'rinib tursa (katta ekran, 12 ta kartochka ekranni to'ldirmadi) keyingisi ham olinadi.
  // Javob tashlansa yoki xato bo'lsa kartochkalar o'zgarmaydi — qayta ulanmaydi (o'zi qayta so'ramaydi)
  useEffect(() => {
    const sentinel = sentinelRef.current;
    // `canObserve` gidratsiyada server qiymati (true) — IntersectionObserver yo'q eski brauzerda birinchi effekt shu
    // yerga kelib yiqilmasin: brauzerning o'zidan tekshiriladi (keyingi chizishda tugma chiqadi)
    if (!canObserve || !sentinel || typeof IntersectionObserver !== 'function') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onNearEnd();
      },
      { rootMargin: AUTOLOAD_MARGIN },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [canObserve, items]);

  return (
    <div className="flex flex-col">
      <ul
        ref={listRef}
        onClickCapture={rememberScroll}
        className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] md:gap-x-5 md:gap-y-7"
      >
        {items.map((product, index) => (
          <li key={product.id} className="min-w-0">
            <ProductCard
              product={product}
              locale={locale}
              sizes={SIZES}
              priority={eager && index < EAGER_CARDS && index < initialItems.length}
            />
          </li>
        ))}
      </ul>
      {/* Ro'yxat oxiri belgisi (cheksiz ro'yxat) */}
      <div ref={sentinelRef} aria-hidden="true" />

      <div ref={controlsRef} className="mt-7 flex flex-col items-center gap-2.5 md:mt-8">
        <p data-shown tabIndex={-1} aria-live="polite" className="text-caption text-muted outline-none md:text-sm">
          {t('catalog.shown', { total: formatNumber(listTotal), shown: formatNumber(shown) })}
        </p>
        <div aria-hidden="true" className="h-1 w-full overflow-hidden rounded-sm bg-line-soft md:w-60">
          <div className="h-1 bg-brand transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
        {load.status === 'error' && (
          <Toast
            kind="error"
            icon={load.offline ? 'offline' : 'alert'}
            title={load.offline ? t('error.offline') : t('catalog.loadError')}
            className="mt-1.5 w-full md:max-w-[420px]"
            action={<ToastRetryButton onClick={loadMore}>{t('common.retry')}</ToastRetryButton>}
          />
        )}
        {/* Keyingi sahifa o'zi kelyapti — tugma o'rnida yuklanish belgisi */}
        {!manual && loading && (
          <p className="mt-1.5 flex h-12 items-center gap-2.5 text-sm text-muted">
            <span
              aria-hidden="true"
              className="size-5 animate-spin rounded-full border-2 border-line-soft border-t-brand motion-reduce:animate-none"
            />
            {t('catalog.loading')}
          </p>
        )}
        {/* Filtr yoki saralash javobi kutilayotganda — yo'q: kech kelgan sahifa o'sha o'tishni bekor qilardi */}
        {manual && hasMore && load.status !== 'error' && !isPending && (
          <Button
            variant="secondary"
            size="lg"
            // `disabled` emas: tugma fokusni yo'qotmaydi (klaviatura), takroriy bosish `busy` bilan to'xtatiladi
            onClick={loadMoreByHand}
            aria-busy={loading || undefined}
            className={cn(
              'mt-1.5 h-12 w-full rounded-btn-sm border border-ink bg-white text-[15px] hover:bg-surface md:w-auto md:px-8',
              loading && 'cursor-wait text-muted',
            )}
          >
            {loading ? t('catalog.loading') : t('catalog.loadMore')}
          </Button>
        )}
      </div>

      <RefreshOnExpiry
        at={nextExpiry(
          items.map((product) => product.saleEndsAt),
          renderedAt,
        )}
        renderedAt={renderedAt}
      />
    </div>
  );
}
