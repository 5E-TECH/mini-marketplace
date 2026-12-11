'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CloseIcon, FilterIcon } from '@/components/icons';
import { useLocale, useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { browserFetchList } from '@/lib/catalog/browser';
import { filterCountLabel, showButtonLabel } from '@/lib/catalog/format';
import { countProducts } from '@/lib/catalog/load';
import {
  activeFilterCount,
  catalogApiQuery,
  catalogHref,
  clearFilters,
  normalizePriceRange,
  type CatalogFilters,
} from '@/lib/catalog/params';
import { useCatalog } from './CatalogContext';
import { SwitchRow, TypeChips } from './FilterControls';
import { PriceRange } from './PriceRange';
import { typeOptionsForPrice, type CatalogTypes, type PriceBounds } from './types';
import { useBodyScrollLock } from './useBodyScrollLock';

const DESKTOP_QUERY = '(min-width: 900px)';
/** Oyna ochilganda tarixga qo'shiladigan yozuv belgisi: telefonning «Orqaga» tugmasi oynani yopadi */
export const SHEET_HISTORY_KEY = 'nafisCatalogFilter';
/** Tanlov o'zgargach son shuncha kutib so'raladi (har harfga so'rov ketmaydi) */
const COUNT_DELAY_MS = 250;

interface Draft {
  /** Tanlangan tur; null — «Hammasi» */
  type: string | null;
  filters: CatalogFilters;
}

interface FilterSheetProps {
  types: CatalogTypes;
  priceBounds: PriceBounds | null;
  /** Joriy natija soni (tanlov o'zgarmaguncha tugmada shu) */
  total: number;
  className?: string;
}

const historyState = () => window.history.state as Record<string, unknown> | null;

/** Narx oralig'i to'g'ri tartibda (API «dan» > «gacha» ga 400 beradi) */
function normalized(filters: CatalogFilters): CatalogFilters {
  const { priceFrom, priceTo } = normalizePriceRange(filters.priceFrom, filters.priceTo);
  return { ...filters, priceFrom, priceTo };
}

/**
 * Mobil filtr: «Filtr» tugmasi (tanlangan filtrlar soni bilan) va pastdan chiqadigan oyna (MobileFilter maketi).
 * Oynadagi tanlov darhol qo'llanmaydi: tugmadagi son yangilanadi («12 ta mahsulotni ko'rsatish»), «Ko'rsatish»
 * bosilganda filtrlar URL'ga yoziladi va oyna yopiladi. Telefonning «Orqaga» tugmasi oynani yopadi, sahifadan
 * chiqib ketmaydi: ochilganda tarixga shu sahifaning o'zi qo'shiladi, «Orqaga» o'sha yozuvni olib tashlaydi.
 */
export function FilterSheet({ types, priceBounds, total, className }: FilterSheetProps) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  const { path, filters, navigate } = useCatalog();
  const dialogRef = useRef<HTMLDialogElement>(null);
  /** Shu ochilishning tarix yozuvi belgisi (eski yoki boshqa ochilishniki bilan adashmaslik uchun) */
  const entryToken = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({ type: types.selected, filters });
  /** Har ochilishda oshadi: narx maydonlaridagi oldingi ochilishdan qolgan yozuv va xabar tashlanadi */
  const [opened, setOpened] = useState(0);
  // Tanlov uchun so'ralgan son (qaysi havola uchun ekani bilan — eskisi yangi tanlovga ko'rsatilmaydi)
  const [counted, setCounted] = useState<{ href: string; count: number | null } | null>(null);
  const activeCount = activeFilterCount(filters);
  useBodyScrollLock(open);

  const currentHref = catalogHref(path, filters);
  // Tur tanlanmagan — «Hammasi»; ro'yxatda yo'q (bola kategoriya, turlar olinmagan) — joriy sahifa
  const draftPath =
    draft.type === null ? types.all.path : (types.options.find((option) => option.slug === draft.type)?.path ?? path);
  const draftFilters = normalized(draft.filters);
  const draftHref = catalogHref(draftPath, draftFilters);
  // Tanlov o'zgarmagan — joriy natija soni; o'zgargan — so'ralgan son (kelguncha «Ko'rsatish»)
  const count = draftHref === currentHref ? total : counted?.href === draftHref ? counted.count : null;

  /** Hozir shu ochilishning tarix yozuvidamizmi */
  const onSheetEntry = useCallback(
    () => entryToken.current !== null && historyState()?.[SHEET_HISTORY_KEY] === entryToken.current,
    [],
  );

  // Sahifa oyna ochiq turganda yangilangan bo'lsa — yozuvda eski belgi qolgan: olib tashlanadi
  useEffect(() => {
    const state = historyState();
    if (state?.[SHEET_HISTORY_KEY] === undefined) return;
    const { [SHEET_HISTORY_KEY]: _stale, ...rest } = state;
    window.history.replaceState(rest, '');
  }, []);

  const show = () => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    setDraft({ type: types.selected, filters });
    setOpened((current) => current + 1);
    entryToken.current = `${Date.now()}`;
    window.history.pushState({ ...historyState(), [SHEET_HISTORY_KEY]: entryToken.current }, '');
    dialog.showModal();
    setOpen(true);
  };

  /** ×, Esc, fon bosilsa: tarixdagi oyna yozuvi olib tashlanadi (popstate oynani yopadi) */
  const requestClose = useCallback(() => {
    if (onSheetEntry()) window.history.back();
    else dialogRef.current?.close();
  }, [onSheetEntry]);

  // «Orqaga» (telefon tugmasi yoki brauzer) — oyna yopiladi, sahifa o'z joyida qoladi
  useEffect(() => {
    if (!open) return;
    const onPopState = () => {
      if (!onSheetEntry()) dialogRef.current?.close();
    };
    const desktop = window.matchMedia(DESKTOP_QUERY);
    const onDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) requestClose();
    };
    window.addEventListener('popstate', onPopState);
    desktop.addEventListener('change', onDesktop);
    return () => {
      window.removeEventListener('popstate', onPopState);
      desktop.removeEventListener('change', onDesktop);
    };
  }, [open, requestClose, onSheetEntry]);

  // Tanlov o'zgarsa — tugmadagi son (S: chip tanlanganda son o'zgaradi). Xato bo'lsa — «Ko'rsatish»
  useEffect(() => {
    if (!open || draftHref === currentHref) return;
    const controller = new AbortController();
    const query = catalogApiQuery(normalized(draft.filters), draft.type ?? types.all.category);
    const timer = window.setTimeout(() => {
      countProducts(browserFetchList(locale, controller.signal), query).then(
        (value) => setCounted({ href: draftHref, count: value }),
        () => {
          if (!controller.signal.aborted) setCounted({ href: draftHref, count: null });
        },
      );
    }, COUNT_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, draft, draftHref, currentHref, locale, types.all.category]);

  // Oyna tashqarisi (qoraytirilgan fon) bosilsa — yopiladi
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target === dialog || target.dataset.sheetBackdrop !== undefined) requestClose();
    };
    dialog.addEventListener('click', onClick);
    return () => dialog.removeEventListener('click', onClick);
  }, [requestClose]);

  const submit = () => {
    // «Dan» > «gacha» bo'lsa — joyi shu yerda almashtiriladi (draftHref'da). Maydonlarda almashtirilmaydi: mijoz
    // klaviaturani yopib, keyin ikkinchi maydonni yozishi mumkin (100–200 → «dan» 300 000, «gacha» 400 000)
    const href = draftHref;
    if (href === currentHref) {
      requestClose();
      return;
    }
    const onEntry = onSheetEntry();
    dialogRef.current?.close();
    // Oyna yozuvi yangi natija bilan almashtiriladi: «Orqaga» — oldingi filtrlarga
    navigate(href, { replace: onEntry, scroll: true });
  };

  const setFilters = (patch: Partial<CatalogFilters>) =>
    setDraft((current) => ({ ...current, filters: { ...current.filters, ...patch } }));

  const titleId = `${id}-title`;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={show}
        className={cn(
          'flex h-11 items-center justify-center gap-2 rounded-btn-sm border border-field bg-white text-sm font-semibold text-ink',
          className,
        )}
      >
        <FilterIcon size={18} />
        {t('catalog.filter')}
        {activeCount > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-xs font-bold text-white">
            <span aria-hidden="true">{activeCount}</span>
            <span className="sr-only">{filterCountLabel(activeCount, locale, t)}</span>
          </span>
        )}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => {
          entryToken.current = null;
          setOpen(false);
        }}
        onCancel={(event) => {
          event.preventDefault();
          requestClose();
        }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-ink backdrop:bg-ink/48"
      >
        <div data-sheet-backdrop="" className="flex h-full items-end">
          <section className="flex max-h-[min(620px,calc(100dvh-48px))] w-full flex-col rounded-t-[24px] bg-white motion-safe:animate-[sheet-in_220ms_ease-out]">
            <div aria-hidden="true" className="flex justify-center pt-2.5 pb-1">
              <span className="h-[5px] w-10 rounded-full bg-field" />
            </div>
            <div className="flex items-center justify-between pt-1 pr-2 pb-2 pl-4">
              <h2 id={titleId} className="font-display text-h2 font-extrabold">
                {t('catalog.filter')}
              </h2>
              <button
                type="button"
                onClick={requestClose}
                aria-label={t('common.close')}
                className="flex size-11 items-center justify-center rounded-btn-sm text-ink hover:bg-surface"
              >
                <CloseIcon size={22} strokeWidth={2} />
              </button>
            </div>

            <div className="flex flex-1 flex-col gap-[22px] overflow-y-auto overscroll-contain px-4 pt-1 pb-4">
              {types.options.length > 0 && (
                <section aria-labelledby={`${id}-types`}>
                  <h3 id={`${id}-types`} className="mb-2.5 text-[15px] font-semibold">
                    {t('catalog.types')}
                  </h3>
                  <TypeChips
                    options={typeOptionsForPrice(types.options, draftFilters)}
                    selected={draft.type}
                    onSelect={(type) => setDraft((current) => ({ ...current, type }))}
                  />
                </section>
              )}

              <section aria-labelledby={`${id}-price`}>
                <h3 id={`${id}-price`} className="mb-2.5 text-[15px] font-semibold">
                  {t('catalog.price')}
                </h3>
                <PriceRange
                  resetKey={opened}
                  size="sheet"
                  priceFrom={draft.filters.priceFrom}
                  priceTo={draft.filters.priceTo}
                  bounds={priceBounds}
                  onChange={(value) => setFilters(value)}
                />
              </section>

              <div className="flex flex-col">
                <SwitchRow
                  label={t('catalog.inStock')}
                  checked={Boolean(draft.filters.inStock)}
                  onChange={(checked) => setFilters({ inStock: checked || undefined })}
                />
                <SwitchRow
                  label={t('catalog.onSale')}
                  checked={Boolean(draft.filters.onSale)}
                  onChange={(checked) => setFilters({ onSale: checked || undefined })}
                />
              </div>
            </div>

            {/* `data-toast-avoid` — bildirishnoma (oflayn xabari) oyna ichida shu tugmalar ustida turadi */}
            <div
              data-toast-avoid
              className="grid grid-cols-[1fr_2fr] gap-2.5 border-t border-line-soft px-4 pt-3 pb-[calc(24px+env(safe-area-inset-bottom))]"
            >
              <button
                type="button"
                onClick={() => setDraft({ type: null, filters: clearFilters(draft.filters) })}
                className="h-[52px] rounded-btn border border-field bg-white text-[15px] font-semibold text-ink hover:bg-surface"
              >
                {t('catalog.clear')}
              </button>
              <button
                type="button"
                onClick={submit}
                // Tor ekranda (360 px, uz) matn 2 qatorga o'tadi — kesilmaydi
                className="h-[52px] rounded-btn bg-brand px-3 text-[15px] leading-[18px] font-semibold text-balance text-white hover:bg-ink"
              >
                <span aria-live="polite">{showButtonLabel(count, locale, t)}</span>
              </button>
            </div>
          </section>
        </div>
      </dialog>
    </>
  );
}
