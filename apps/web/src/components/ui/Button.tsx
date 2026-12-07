import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'outline' | 'secondary';
export type ButtonSize = 'lg' | 'md';

interface StyleProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Butun kenglikda (mobil formalar, oynalar) */
  block?: boolean;
}

const base =
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold no-underline transition-colors duration-150';

const sizes: Record<ButtonSize, string> = {
  // 52 px — asosiy harakat («Savatga qo'shish»), 44 px — ikkinchi darajali (bosish maydoni ≥ 44 px)
  lg: 'h-[52px] rounded-btn px-6 text-base',
  md: 'h-11 rounded-btn-sm px-4 text-sm',
};

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-white hover:bg-ink hover:text-white',
  outline: 'border-[1.5px] border-brand bg-white text-brand hover:bg-surface hover:text-brand',
  secondary: 'bg-surface text-ink hover:bg-line-soft hover:text-ink',
};

/** Faol emas: UI-kitdagi «Faol emas» ko'rinishi, variantdan qat'i nazar bir xil */
const disabledStyle =
  'disabled:border-0 disabled:bg-line-soft disabled:text-disabled aria-disabled:bg-line-soft aria-disabled:text-disabled aria-disabled:border-0';

export function buttonClass({ variant = 'primary', size = 'lg', block }: StyleProps, className?: string): string {
  return cn(base, sizes[size], variants[variant], disabledStyle, block && 'w-full', className);
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & StyleProps & { icon?: ReactNode };

export function Button({ variant, size, block, icon, className, type = 'button', children, ...props }: ButtonProps) {
  return (
    <button type={type} className={buttonClass({ variant, size, block }, className)} {...props}>
      {icon}
      {children}
    </button>
  );
}

type ButtonLinkProps = ComponentProps<typeof Link> & StyleProps & { icon?: ReactNode };

/** Tugma ko'rinishidagi havola (sahifaga o'tish uchun — `<a>`, `<button>` emas). */
export function ButtonLink({ variant, size, block, icon, className, children, ...props }: ButtonLinkProps) {
  return (
    <Link className={buttonClass({ variant, size, block }, className)} {...props}>
      {icon}
      {children}
    </Link>
  );
}
