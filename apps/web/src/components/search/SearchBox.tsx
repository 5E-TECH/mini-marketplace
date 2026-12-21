'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon, SearchIcon } from '@/components/icons';
import { useLocale, useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { pluralForm } from '@/lib/format';
import { announceLeaving } from '@/lib/navigation/leaving';
import type { SearchSuggestions } from '@/lib/search/api';
import { isShortQuery, SUGGEST_QUERY_MAX } from '@/lib/search/key';
import { cleanQuery, searchHref, searchPath } from '@/lib/search/params';
import { SuggestionList, suggestOptions, type SuggestOption } from './SuggestionList';
import { useSuggestions } from './useSuggestions';

/** Desktopda takliflar oynasi maydondan kengroq bo'lishi mumkin (DesktopSearch: 560 px) */
const WIDE_LIST = 560;
const DESKTOP = 900;
/** Ekran chetidan bo'sh joy */
const GUTTER = 16;
/** Maydon va oyna orasidagi masofa (`top-[calc(100%+8px)]`) va oyna ostidagi bo'sh joy */
const GAP = 8;
/** Klaviatura ochiq, joy juda oz bo'lsa ham ro'yxat shundan past bo'lmaydi (sahifa surilib ko'rinadi) */
const MIN_LIST_HEIGHT = 160;

interface DropdownBox {
  left: number;
  width: number;
  maxHeight: number;
}

/**
 * Takliflar oynasining joyi: ekrandan chiqib ketmaydi (o'ngda joy bo'lmasa chapga suriladi) va balandligi ko'rinadigan
 * qismga sig'adi — telefonda klaviatura ochilganda ham (`visualViewport`) oxirigacha surib ko'rsa bo'ladi (S).
 */
function useDropdownBox(anchor: RefObject<HTMLElement | null>, open: boolean): DropdownBox | null {
  const [box, setBox] = useState<DropdownBox | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const node = anchor.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const viewport = document.documentElement.clientWidth;
      const visual = window.visualViewport;
      const bottom = visual ? visual.offsetTop + visual.height : window.innerHeight;
      // Telefon/planshet — ekran enicha (chetlarida 16 px, «Orqaga» tugmasi ostidan ham); desktop — maydon tagida,
      // kamida 560 px, o'ngda joy bo'lmasa chapga suriladi
      const wide = viewport >= DESKTOP;
      const width = wide ? Math.min(Math.max(rect.width, WIDE_LIST), viewport - GUTTER * 2) : viewport - GUTTER * 2;
      let left = wide ? 0 : GUTTER - rect.left;
      if (rect.left + left + width > viewport - GUTTER) left = viewport - GUTTER - width - rect.left;
      if (rect.left + left < GUTTER) left = GUTTER - rect.left;
      const next = {
        left: Math.round(left),
        width: Math.round(width),
        maxHeight: Math.max(MIN_LIST_HEIGHT, Math.floor(bottom - rect.bottom - GAP * 2)),
      };
      setBox((prev) =>
        prev && prev.left === next.left && prev.width === next.width && prev.maxHeight === next.maxHeight ? prev : next,
      );
    };
    update();
    const visual = window.visualViewport;
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, { passive: true });
    visual?.addEventListener('resize', update);
    visual?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update);
      visual?.removeEventListener('resize', update);
      visual?.removeEventListener('scroll', update);
    };
  }, [anchor, open]);
  return box;
}

/**
 * Qidiruv sahifasida (`/uz/search?q=…`) — URL'dagi so'rov, boshqa sahifada — bo'sh. Maydon shu bilan chiziladi
 * (serverda ham) va URL o'zgarsa («Orqaga»/«Oldinga», boshqa so'rov chipi, boshqa maydondagi qidiruv) yangilanadi.
 */
function useUrlQuery(): string {
  const pathname = usePathname();
  const params = useSearchParams();
  const locale = useLocale();
  return pathname === searchPath(locale) ? cleanQuery(params.get('q')) : '';
}

export interface SearchBoxProps {
  /** Placeholder va maydon nomi */
  label: string;
  /** Forma nomi (sahifada bir nechta qidiruv bo'lsa — 404) */
  formLabel?: string;
  /** Birinchi chizilishdagi matn (qidiruv sahifasi — joriy so'rov, serverda ham ko'rinadi) */
  defaultValue?: string;
  autoFocus?: boolean;
  /** Ko'rinadigan «Qidirish» tugmasi (404); yo'q bo'lsa — Enter / klaviaturadagi «Qidirish» */
  submitLabel?: string;
  /** Tashqi forma */
  className?: string;
  /** Maydon (ikonka, input, ×) ko'rinishi */
  fieldClassName?: string;
  /** Submit tugmasi ko'rinishi */
  submitClassName?: string;
  /** Maydon oldidan (masalan, «Orqaga» tugmasi) */
  before?: ReactNode;
}

/**
 * Qidiruv maydoni takliflar bilan (FE-05). JavaScript'siz — oddiy forma (`/search?q=…`).
 *
 * - Yozish to'xtashi bilan takliflar (so'rovlar, kategoriyalar, mahsulotlar), mos qism qalin (TC1).
 * - ↑ ↓ — variantlar, Enter — tanlangani yoki qidiruv, Esc — oynani yopadi (C). × — matnni tozalaydi (S).
 * - Bo'sh yoki faqat bo'sh joy — hech narsa yuborilmaydi (C). Matn React orqali chiqadi — `<script>` bajarilmaydi.
 * - Qidiruv bosilganda klaviatura yopiladi (telefon), «Orqaga» — oldingi so'rovga (har qidiruv tarixda).
 */
export function SearchBox(props: SearchBoxProps) {
  // `useSearchParams` alohida qismda (`Suspense`): statik chiziladigan sahifa unga bog'lanib qolmaydi
  return (
    <Suspense fallback={<SearchField {...props} />}>
      <UrlSearchBox {...props} />
    </Suspense>
  );
}

function UrlSearchBox(props: SearchBoxProps) {
  const urlQuery = useUrlQuery();
  return <SearchField {...props} defaultValue={urlQuery || props.defaultValue} urlQuery={urlQuery} />;
}

/** Klaviatura bilan tanlangan variant — qaysi takliflar ro'yxatida (yangi ro'yxat kelsa tanlov tushadi) */
interface Cursor {
  list: SearchSuggestions | null;
  index: number;
}
const NO_CURSOR: Cursor = { list: null, index: -1 };

function SearchField({
  label,
  formLabel,
  defaultValue = '',
  autoFocus,
  submitLabel,
  className,
  fieldClassName,
  submitClassName,
  before,
  urlQuery,
}: SearchBoxProps & { urlQuery?: string }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const listId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState<Cursor>(NO_CURSOR);

  const { data, stale } = useSuggestions(locale, value, open);
  const typed = cleanQuery(value);
  const options = data ? suggestOptions(data, locale, listId, typed) : [];
  // 1 harfda API mahsulot qidirmaydi: so'rov va kategoriya bo'lmasa — oyna ochilmaydi («hech narsa topilmadi» yolg'on
  // bo'lardi, Enter bosilsa natijalar bor)
  const visible = open && data !== null && (options.length > 0 || !isShortQuery(data.query));
  // Tanlov shu ro'yxatniki bo'lsa: «fut» ro'yxatida tanlangan qator «futb» javobi kelganda boshqa narsaga o'tib qolmaydi
  const active = visible && cursor.list === data ? cursor.index : -1;
  const activeOption = options[active] ?? null;
  const activeId = activeOption?.id;
  const box = useDropdownBox(anchorRef, visible);

  // URL'dagi so'rov o'zgardi — maydon ham (birinchi chizilishda u allaqachon `defaultValue`)
  const syncedQuery = useRef(urlQuery);
  useEffect(() => {
    if (urlQuery === undefined || urlQuery === syncedQuery.current) return;
    syncedQuery.current = urlQuery;
    setValue(urlQuery);
    setOpen(false);
    setCursor(NO_CURSOR);
  }, [urlQuery]);

  // Bo'sh qidiruv sahifasi: serverdagi HTML'ning vaqtinchalik nusxasi almashganda brauzerning `autofocus`i yo'qoladi
  // (gidratatsiyada React fokus bermaydi) — fokus hali hech qayerda bo'lmasa, maydonga qaytariladi
  useEffect(() => {
    if (autoFocus && document.activeElement === document.body) inputRef.current?.focus();
  }, [autoFocus]);

  // Klaviatura bilan tanlangan variant ko'rinib tursin (uzun ro'yxat surilgan bo'lsa). Faqat tanlov o'zgarganda —
  // sahifa surilganda qayta tortilmaydi
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  const close = () => {
    setOpen(false);
    setCursor(NO_CURSOR);
  };

  /** Qidiruv yoki variant: oyna yopiladi, telefonda klaviatura ham (maydon fokusdan chiqadi) */
  const leave = () => {
    close();
    inputRef.current?.blur();
  };

  const pick = (option: SuggestOption) => {
    if (option.kind === 'query' || option.kind === 'all') setValue(option.query);
    leave();
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    setValue(event.target.value);
    setCursor(NO_CURSOR);
    setOpen(true);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!typed) {
      inputRef.current?.focus();
      return;
    }
    setValue(typed);
    leave();
    announceLeaving();
    router.push(searchHref(locale, { q: typed }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!visible) {
          if (typed) setOpen(true);
          return;
        }
        event.preventDefault();
        if (!options.length) return;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        // Oxiridan keyin — maydonga (hech biri tanlanmagan), keyin yana boshiga
        const next = active + step;
        setCursor({ list: data, index: next >= options.length ? -1 : next < -1 ? options.length - 1 : next });
        return;
      }
      case 'Enter':
        if (activeOption) {
          event.preventDefault();
          pick(activeOption);
          announceLeaving();
          router.push(activeOption.href);
        }
        return;
      case 'Escape':
        // Oyna ochiq — faqat yopiladi (brauzer `type=search` matnini o'chirmasin); yopiq — matn tozalanadi
        if (visible) {
          event.preventDefault();
          close();
        } else if (value) {
          event.preventDefault();
          setValue('');
        }
        return;
      default:
        return;
    }
  };

  /** Fokus formadan chiqsa (Tab, sahifaning boshqa joyini bosish) — oyna yopiladi */
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!formRef.current?.contains(event.relatedTarget as Node | null)) close();
  };

  const clear = () => {
    setValue('');
    close();
    inputRef.current?.focus();
  };

  // Eski javob (yangisi kutilmoqda) — soni aytilmaydi, yangisi kelganda aytiladi
  const announcement =
    !visible || stale
      ? ''
      : options.length
        ? t(`search.suggestionCount.${pluralForm(locale, options.length)}`, { count: options.length })
        : t('search.noSuggestions', { query: data.query });

  return (
    <form
      role="search"
      aria-label={formLabel}
      action={searchPath(locale)}
      method="get"
      ref={formRef}
      onSubmit={onSubmit}
      // Oyna ochiq — butun forma (maydon, oyna, 404 dagi «Qidirish», «Orqaga») xira fon (z-21) va suzuvchi aloqa
      // tugmasidan (z-20) yuqorida, sarlavhadan (z-30) pastda: forma tugmalari birinchi bosishdayoq ishlaydi
      className={cn('flex min-w-0 items-center gap-2', visible && 'relative z-[25]', className)}
    >
      {before}
      <div ref={anchorRef} className="relative min-w-0 flex-1">
        <label
          className={cn(
            'flex h-11 min-w-0 items-center gap-2.5 rounded-field bg-surface pr-1.5 pl-3.5 text-muted',
            'focus-within:ring-2 focus-within:ring-brand',
            fieldClassName,
          )}
        >
          <SearchIcon size={18} className="shrink-0" />
          <input
            ref={inputRef}
            type="search"
            name="q"
            value={value}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onBlur={onBlur}
            onFocus={() => typed && setOpen(true)}
            onClick={() => typed && setOpen(true)}
            required
            // URL'dan kelgan so'rov ham (`cleanQuery` — 200 gacha) sig'adi: aks holda tahrirdan keyin forma yuborilmaydi
            maxLength={SUGGEST_QUERY_MAX}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- bo'sh qidiruv sahifasi: kirgan zahoti yozish
            autoFocus={autoFocus}
            placeholder={label}
            aria-label={label}
            role="combobox"
            aria-expanded={visible && options.length > 0}
            aria-controls={visible && options.length > 0 ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={activeOption?.id}
            className="h-full min-w-0 flex-1 bg-transparent text-body text-ellipsis text-ink placeholder:text-muted focus-visible:outline-hidden [&::-webkit-search-cancel-button]:appearance-none"
          />
          {value && (
            <button
              type="button"
              onClick={clear}
              onBlur={onBlur}
              aria-label={t('search.clear')}
              // 32 px tugma, bosish maydoni 44 px (har tomonga 6 px)
              className="relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface text-muted after:absolute after:-inset-1.5 after:content-[''] hover:bg-line-soft hover:text-ink"
            >
              <CloseIcon size={14} strokeWidth={2.4} />
            </button>
          )}
        </label>
        {visible && (
          <SuggestionList
            listId={listId}
            data={data}
            options={options}
            activeId={activeOption?.id ?? null}
            stale={stale}
            locale={locale}
            t={t}
            onPick={pick}
            style={box ?? undefined}
          />
        )}
      </div>
      {submitLabel && (
        <button type="submit" className={submitClassName}>
          {submitLabel}
        </button>
      )}
      <span role="status" className="sr-only">
        {announcement}
      </span>
      {visible &&
        // Sahifa xiralashadi, sarlavha esa yo'q (DesktopSearch): fon `body` da, sarlavhadan (SiteHeader va 404 dagi
        // SimpleHeader — z-30) pastda — sarlavhadagi havolalar birinchi bosishdayoq ishlaydi. Fon bosilsa maydon fokusni
        // yo'qotadi — oyna yopiladi
        createPortal(
          <div aria-hidden="true" data-search-backdrop="" className="fixed inset-0 z-[21] bg-ink/20" />,
          document.body,
        )}
    </form>
  );
}
