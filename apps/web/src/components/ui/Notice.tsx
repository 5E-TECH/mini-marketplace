import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { AlertIcon, CheckIcon, CloseIcon, CopyIcon, OfflineIcon } from '@/components/icons';
import { cn } from '@/lib/cn';

/** Forma tepasidagi xato bloki: «3 ta maydonni to'ldiring: …» */
export function FormAlert({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      role="alert"
      className={cn(
        'flex gap-2.5 rounded-field border border-sale-line bg-sale-soft px-3.5 py-3 text-sm leading-5 text-sale-ink',
        className,
      )}
    >
      <AlertIcon size={20} className="mt-px shrink-0 text-sale" />
      <div>{children}</div>
    </div>
  );
}

type ToastKind = 'success' | 'info' | 'error';

interface ToastProps {
  kind?: ToastKind;
  title: ReactNode;
  description?: ReactNode;
  /** O'ng tomondagi harakat (havola yoki tugma) */
  action?: ReactNode;
  icon?: 'check' | 'copy' | 'offline' | 'alert';
  /**
   * `true` (standart) — o'zi `role="status"` / `role="alert"`: sahifa ichidagi bitta xabar (masalan «Yana yuklash»
   * xatosi). Umumiy navbat (`components/feedback/Toaster`) `false` beradi — u bitta live region orqali e'lon qiladi,
   * aks holda matn ikki marta o'qiladi.
   */
  live?: boolean;
  className?: string;
}

const icons = {
  check: CheckIcon,
  copy: CopyIcon,
  offline: OfflineIcon,
  alert: AlertIcon,
};

/** Qora bildirishnomadagi oq tugma/havola: «Savatga oʻtish» (36 px, bosish maydoni 44 px) */
export const toastActionClass =
  'hit-area flex h-9 shrink-0 items-center rounded-[10px] bg-white px-3 text-[13px] font-semibold whitespace-nowrap text-ink no-underline hover:bg-surface hover:text-ink';

/** Xato bildirishnomasidagi «Qayta urinish»: oq fon, qizil chegara (SiteStates) */
export const toastRetryClass =
  'hit-area h-9 shrink-0 rounded-[10px] border border-sale bg-white [--hit-border:1px] px-3 text-caption font-semibold whitespace-nowrap text-sale hover:bg-sale-soft disabled:cursor-wait disabled:opacity-70';

/** Xato bildirishnomasidagi «Qayta urinish» tugmasi */
export function ToastRetryButton({ className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={cn(toastRetryClass, className)} {...props}>
      {children}
    </button>
  );
}

/** Bildirishnomani yopish (×): xato xabari o'zi yopilmaydi — tugma bosilguncha turadi */
export function ToastCloseButton({
  label,
  tone = 'error',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: 'error' | 'dark' }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cn(
        'hit-area -mr-1 flex size-9 shrink-0 items-center justify-center rounded-[10px]',
        tone === 'error' ? 'text-sale-ink hover:bg-sale-line' : 'text-white hover:bg-ink-2',
        className,
      )}
      {...props}
    >
      <CloseIcon size={18} />
    </button>
  );
}

/**
 * Bildirishnoma (SiteStates «Bildirishnomalar»): pastda chiqadi.
 * `success`/`info` — qora fon, o'zi yopiladi; `error` — och qizil, tugma bosilguncha turadi.
 * Chiqarish, navbat va yopish — `components/feedback/toast` (`showToast`).
 */
export function Toast({ kind = 'success', title, description, action, icon, live = true, className }: ToastProps) {
  if (kind === 'error') {
    const Icon = icons[icon ?? 'offline'];
    return (
      <div
        role={live ? 'alert' : undefined}
        className={cn(
          'flex items-center gap-3 rounded-card border border-sale-line bg-sale-soft py-3 pr-3 pl-3.5 text-sale-ink',
          className,
        )}
      >
        <Icon size={22} className="shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold">{title}</span>
          {description && <span className="text-xs">{description}</span>}
        </span>
        {action}
      </div>
    );
  }
  const Icon = icons[icon ?? (kind === 'success' ? 'check' : 'copy')];
  return (
    <div
      role={live ? 'status' : undefined}
      // To'q fonda fokus chizig'i oq (brend rangi ko'rinmaydi)
      className={cn(
        'flex items-center gap-3 rounded-card bg-ink py-3 pr-3 pl-3.5 text-white shadow-toast [&_:focus-visible]:outline-white',
        className,
      )}
    >
      <span
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full',
          kind === 'success' ? 'bg-ok' : 'bg-ink-2',
        )}
      >
        <Icon size={16} className="text-white" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold">{title}</span>
        {description && <span className="truncate text-xs text-toast-sub">{description}</span>}
      </span>
      {action}
    </div>
  );
}
