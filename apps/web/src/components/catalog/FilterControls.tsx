'use client';

import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';
import { CheckIcon } from '@/components/icons';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import type { CatalogTypeOption } from './types';

/**
 * Tumbler (mobil filtr oynasi): butun qator bosiladi (52 px), ekran o'quvchi uchun `role="switch"`.
 */
export function SwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-[52px] w-full items-center justify-between gap-3 border-t border-line-soft text-left text-[15px] text-ink"
    >
      <span>{label}</span>
      <span
        aria-hidden="true"
        className={cn(
          'flex h-8 w-[52px] shrink-0 rounded-2xl p-[3px] transition-colors duration-150',
          checked ? 'justify-end bg-brand' : 'justify-start bg-switch-off',
        )}
      >
        <span className="size-[26px] rounded-full bg-white shadow-segment" />
      </span>
    </button>
  );
}

/** Belgilash katakchasi (desktop paneli): yorliq chapda, katakcha o'ngda — maketdagidek */
export function CheckRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-[15px]">
      {label}
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-5 shrink-0 cursor-pointer accent-brand"
      />
    </label>
  );
}

/** «Turi» chiplari (mobil filtr oynasi): bittasi tanlanadi, tanlanganini yana bosish — «Hammasi» */
export function TypeChips({
  options,
  selected,
  onSelect,
}: {
  options: CatalogTypeOption[];
  selected: string | null;
  onSelect: (slug: string | null) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = option.slug === selected;
        return (
          <button
            key={option.slug}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(on ? null : option.slug)}
            className={cn(
              // 38 px — bosish maydoni har tomonga 4 px (46 px)
              'hit-area h-[38px] rounded-full px-3.5 text-sm font-semibold',
              on
                ? 'border-[1.5px] border-brand bg-brand text-white [--hit-border:1.5px]'
                : 'border border-field bg-white text-ink [--hit-border:1px]',
            )}
          >
            {option.name}
            {option.count !== null && <span className="ml-1 font-medium opacity-75">{formatNumber(option.count)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * «Turi» ro'yxati (desktop paneli): har biri — o'z sahifasiga havola (filtrlar saqlanadi).
 * Tanlangani belgilangan, «Hammasi» — ota bo'lim. Bittasi tanlanadi (API bitta kategoriya qabul qiladi).
 */
export function TypeList({
  allLabel,
  allHref,
  options,
  selected,
  hrefOf,
  onNavigate,
}: {
  allLabel: string;
  allHref: string;
  options: CatalogTypeOption[];
  selected: string | null;
  hrefOf: (option: CatalogTypeOption) => string;
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const row = (key: string, href: string, current: boolean, children: ReactNode) => (
    <li key={key}>
      <Link
        href={href}
        aria-current={current ? 'page' : undefined}
        onClick={onNavigate}
        className={cn(
          'flex min-h-11 items-center gap-2.5 text-[15px] no-underline hover:text-brand',
          current ? 'font-semibold text-ink' : 'text-ink',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border',
            current ? 'border-brand bg-brand text-white' : 'border-field bg-white',
          )}
        >
          {current && <CheckIcon size={12} />}
        </span>
        {children}
      </Link>
    </li>
  );

  return (
    <ul className="flex flex-col">
      {row('', allHref, selected === null, <span className="flex-1">{allLabel}</span>)}
      {options.map((option) =>
        row(
          option.slug,
          hrefOf(option),
          option.slug === selected,
          <>
            <span className="min-w-0 flex-1">{option.name}</span>
            {option.count !== null && (
              <span className="text-caption font-normal text-muted">{formatNumber(option.count)}</span>
            )}
          </>,
        ),
      )}
    </ul>
  );
}
