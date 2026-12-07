import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type BadgeVariant = 'sale' | 'new' | 'hit' | 'available' | 'low' | 'out';

const variants: Record<BadgeVariant, string> = {
  sale: 'bg-sale text-white font-bold',
  new: 'bg-ink text-white',
  hit: 'bg-brand text-white',
  available: 'bg-ok-soft text-ok-ink',
  low: 'bg-warn-soft text-warn-ink',
  out: 'bg-line-soft text-out-ink',
};

interface BadgeProps {
  variant: BadgeVariant;
  children: ReactNode;
  /** `sm` — kartochka rasmi ustida (24 px), `md` — oddiy (26 px) */
  size?: 'sm' | 'md';
  className?: string;
}

/** Belgi: −20%, Yangi, Xit, Mavjud, Kam qoldi, Tugagan. */
export function Badge({ variant, children, size = 'md', className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center whitespace-nowrap rounded-full text-xs font-semibold',
        size === 'md' ? 'h-[26px] px-2.5' : 'h-6 px-2',
        variants[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
