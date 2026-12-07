import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface SectionHeaderProps {
  /** Sarlavha id'si — bo'lim `aria-labelledby` bilan shu nomni oladi */
  id: string;
  title: string;
  /** «Barchasi» havolasi (til bilan) */
  href: string;
  /** Havola matni: mobilda qisqa («Barchasi»), desktopda to'liq («Barcha kategoriyalar») */
  mobileLabel: string;
  desktopLabel: string;
  /** Sarlavha ostidagi qator (aksiya taymeri) */
  children?: ReactNode;
  className?: string;
}

/**
 * Bosh sahifa bo'limi sarlavhasi: chapda nom (va taymer), o'ngda «Barchasi» havolasi.
 * Ekran o'quvchi havolani bo'lim nomi bilan eshitadi: «Barchasi (Aksiyalar)».
 */
export function SectionHeader({ id, title, href, mobileLabel, desktopLabel, children, className }: SectionHeaderProps) {
  return (
    <div
      className={cn(
        'mb-3.5 flex items-center justify-between gap-3 md:mb-[18px]',
        children ? 'items-start md:items-end' : null,
        className,
      )}
    >
      <div className="min-w-0">
        <h2 id={id} className="font-display text-lg leading-6 font-extrabold md:text-[28px] md:leading-[34px]">
          {title}
        </h2>
        {children}
      </div>
      {/*
        Matn qatori 20–24 px — bosish maydoni ::after bilan 44 px gacha (12 px yuqori-pastga; joylashuv o'zgarmaydi,
        sarlavha osti va bo'limlar oralig'iga sig'adi). inline-flex/min-h-11 emas: flex ichida sr-only oldidagi
        bo'shliq yo'qolib, havola nomi o'zgarardi.
      */}
      <Link
        href={href}
        className={cn(
          'relative shrink-0 text-sm font-semibold whitespace-nowrap text-brand no-underline hover:text-ink md:text-[15px]',
          'after:absolute after:-inset-x-1 after:-inset-y-3',
          children ? 'leading-6' : null,
        )}
      >
        <span className="md:hidden">{mobileLabel}</span>
        <span className="hidden md:inline">{desktopLabel}</span>
        {/* bo'shliq span'dan tashqarida: sr-only (absolute) blok ichidagi boshlang'ich bo'shliq yutiladi */}{' '}
        <span className="sr-only">({title})</span>
      </Link>
    </div>
  );
}
