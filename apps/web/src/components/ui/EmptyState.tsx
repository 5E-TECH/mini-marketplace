import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface EmptyStateProps {
  /** Doira ichidagi belgi yoki matn (masalan «404») */
  icon: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  /** Tugmalar — mobilda ustma-ust, kengroq ekranda yonma-yon */
  actions?: ReactNode;
  /** Sahifaning asosiy sarlavhasi bo'lsa — h1 */
  as?: 'h1' | 'h2';
  className?: string;
}

/** Bo'sh holat / 404 / xato: doira, sarlavha, matn va harakat tugmalari. */
export function EmptyState({ icon, title, text, actions, as: Heading = 'h2', className }: EmptyStateProps) {
  return (
    <section className={cn('mx-auto flex w-full max-w-xl flex-col items-center gap-3 px-6 text-center', className)}>
      <div aria-hidden="true" className="relative flex h-[120px] w-[168px] items-center justify-center">
        <span className="absolute size-[120px] rounded-full bg-surface" />
        <span className="relative text-muted">{icon}</span>
      </div>
      <Heading className="mt-2 font-display text-2xl leading-[30px] font-extrabold md:text-4xl md:leading-[44px]">
        {title}
      </Heading>
      {text && (
        <p className="max-w-[300px] text-body text-ink-2 md:max-w-[560px] md:text-[17px] md:leading-[26px]">{text}</p>
      )}
      {actions && (
        <div className="mt-3 flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:justify-center">{actions}</div>
      )}
    </section>
  );
}
