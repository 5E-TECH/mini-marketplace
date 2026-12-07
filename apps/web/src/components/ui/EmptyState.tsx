import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface EmptyStateProps {
  /** Doira ichidagi belgi yoki matn (masalan «404») */
  icon: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  /** Matn va tugmalar orasidagi qo'shimcha qism (404 dagi qidiruv) */
  children?: ReactNode;
  /** Tugmalar — mobilda ustma-ust, kengroq ekranda yonma-yon */
  actions?: ReactNode;
  /** Sahifaning asosiy sarlavhasi bo'lsa — h1 */
  as?: 'h1' | 'h2';
  /**
   * `empty` — sahifa ichidagi bo'sh holat (savat, qidiruv): 96 px doira (SiteStates).
   * `page` — butun sahifa (404, xato): katta doira, desktopda 160 px (Mobile404, Desktop404).
   */
  variant?: 'empty' | 'page';
  className?: string;
}

const styles = {
  empty: {
    section: 'gap-3',
    box: 'size-24',
    circle: 'size-24',
    title: 'text-[22px] leading-7',
    text: 'text-[15px] leading-[22px] text-muted',
  },
  page: {
    section: 'gap-3 md:gap-3.5',
    box: 'h-[120px] w-[168px] md:h-[160px] md:w-[260px]',
    circle: 'size-[120px] md:size-[160px]',
    title: 'text-2xl leading-[30px] md:text-4xl md:leading-[44px]',
    text: 'max-w-[300px] text-body text-ink-2 md:max-w-[560px] md:text-[17px] md:leading-[26px]',
  },
};

/** Bo'sh holat / 404 / xato: doira, sarlavha, matn va harakat tugmalari. */
export function EmptyState({
  icon,
  title,
  text,
  children,
  actions,
  as: Heading = 'h2',
  variant = 'empty',
  className,
}: EmptyStateProps) {
  const s = styles[variant];
  return (
    <section
      className={cn('mx-auto flex w-full max-w-xl flex-col items-center px-6 text-center', s.section, className)}
    >
      <div aria-hidden="true" className={cn('relative flex items-center justify-center', s.box)}>
        <span className={cn('absolute rounded-full bg-surface', s.circle)} />
        <span className="relative text-muted">{icon}</span>
      </div>
      <Heading className={cn('mt-2 font-display font-extrabold', s.title)}>{title}</Heading>
      {text && <p className={s.text}>{text}</p>}
      {children}
      {actions && (
        <div className="mt-3 flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:justify-center">{actions}</div>
      )}
    </section>
  );
}
