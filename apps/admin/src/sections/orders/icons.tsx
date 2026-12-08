import type { ReactNode, SVGProps } from 'react';
import type { IconComponent, IconProps } from '@/components/icons';

/** Maketdagi (AdminOrders, AdminMobile) ikonkalar: 24×24, `currentColor`. */
function icon(paths: ReactNode, defaults: SVGProps<SVGSVGElement> = {}): IconComponent {
  return function Icon({ size = 16, ...props }: IconProps) {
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

export const PhoneIcon = icon(
  <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />,
);
export const TelegramIcon = icon(
  <>
    <path d="M22 2L11 13" />
    <path d="M22 2l-7 20-4-9-9-4 20-7z" />
  </>,
);
export const DownloadIcon = icon(
  <>
    <path d="M12 4v12M7 11l5 5 5-5" />
    <path d="M4 20h16" />
  </>,
);
export const SearchIcon = icon(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </>,
  { strokeWidth: 2 },
);
export const BackIcon = icon(<path d="M15 18l-6-6 6-6" />, { strokeWidth: 2 });
export const CloseIcon = icon(<path d="M6 6l12 12M18 6L6 18" />, { strokeWidth: 2 });
export const FilterIcon = icon(<path d="M4 6h16M7 12h10M10 18h4" />, { strokeWidth: 2 });
export const BoxIcon = icon(
  <>
    <path d="M5 8h14l-1 12H6L5 8z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </>,
);
