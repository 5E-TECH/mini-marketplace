import type { ReactNode } from 'react';
import { AlertIcon, CheckIcon, CopyIcon, OfflineIcon } from '@/components/icons';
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
  className?: string;
}

const icons = {
  check: CheckIcon,
  copy: CopyIcon,
  offline: OfflineIcon,
  alert: AlertIcon,
};

/**
 * Bildirishnoma (SiteStates «Bildirishnomalar»): pastda chiqadi.
 * `success`/`info` — qora fon, o'zi yopiladi; `error` — och qizil, tugma bosilguncha turadi.
 * Chiqarish va yopish mantiqi FE-13 kartasida.
 */
export function Toast({ kind = 'success', title, description, action, icon, className }: ToastProps) {
  if (kind === 'error') {
    const Icon = icons[icon ?? 'offline'];
    return (
      <div
        role="alert"
        className={cn(
          'flex items-center gap-3 rounded-card border border-sale-line bg-sale-soft py-3 pr-3 pl-3.5 text-sale-ink',
          className,
        )}
      >
        <Icon size={22} className="shrink-0" />
        <span className="flex-1 text-sm font-semibold">{title}</span>
        {action}
      </div>
    );
  }
  const Icon = icons[icon ?? (kind === 'success' ? 'check' : 'copy')];
  return (
    <div
      role="status"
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
