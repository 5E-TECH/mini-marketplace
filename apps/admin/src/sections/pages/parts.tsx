import { Button, type ButtonProps } from 'antd';
import type { MouseEvent, ReactNode, SVGProps } from 'react';
import { useHref, useLinkClickHandler } from 'react-router';
import { PAGE_STATUS_LABELS, type PageStatus } from '@/api/pages';
import type { IconComponent, IconProps } from '@/components/icons';

/** Maketdagi (docs/design/AdminPages.dc.html) ikonkalar: 24×24, `currentColor`, chiziq 1.8. */
function icon(paths: ReactNode, defaults: SVGProps<SVGSVGElement> = {}): IconComponent {
  return function Icon({ size = 18, ...props }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        {...defaults}
        {...props}
      >
        {paths}
      </svg>
    );
  };
}

export const EyeIcon = icon(
  <>
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </>,
);
export const EditIcon = icon(
  <>
    <path d="M4 20h4L19 9l-4-4L4 16v4z" />
    <path d="M13 7l4 4" />
  </>,
);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />, { strokeWidth: 2.2 });
export const AlertIcon = icon(
  <>
    <path d="M12 3l10 18H2L12 3z" />
    <path d="M12 10v4M12 17h.01" />
  </>,
  { strokeWidth: 2 },
);
export const LockIcon = icon(
  <>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>,
);
export const BackIcon = icon(<path d="M15 6l-6 6 6 6" />, { strokeWidth: 2 });
export const TrashIcon = icon(
  <>
    <path d="M4 7h16M10 11v6M14 11v6" />
    <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
  </>,
);

/** Tugma ko'rinishidagi havola: yangi oynada ochish ham ishlaydi, oddiy bosishda — ilova ichida o'tish */
export function LinkButton({ to, ...props }: Omit<ButtonProps, 'href' | 'onClick'> & { to: string }) {
  const href = useHref(to);
  const onClick = useLinkClickHandler<HTMLElement>(to);
  return <Button {...props} href={href} onClick={(event: MouseEvent<HTMLElement>) => onClick(event)} />;
}

/** Tillar: «UZ» va «RU» / «RU yoʻq» (maket: sariq belgi). Rus tili sozlamalarda o'chirilgan bo'lsa — faqat «UZ» */
export function LangBadges({ ruMissing, ruEnabled = true }: { ruMissing: boolean; ruEnabled?: boolean | null }) {
  return (
    <span className="adm-pg-langs">
      <span className="adm-pg-lang">UZ</span>
      {ruEnabled === false ? null : ruMissing ? (
        <span className="adm-pg-lang adm-pg-lang--missing">RU yoʻq</span>
      ) : (
        <span className="adm-pg-lang">RU</span>
      )}
    </span>
  );
}

export function StatusPill({ status }: { status: PageStatus }) {
  return <span className={`adm-pg-status adm-pg-status--${status.toLowerCase()}`}>{PAGE_STATUS_LABELS[status]}</span>;
}
