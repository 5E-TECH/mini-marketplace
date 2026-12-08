import type { ReactNode, SVGProps } from 'react';
import type { IconComponent, IconProps } from '@/components/icons';

/** Maketdagi (AdminProducts, AdminMobileProducts) ikonkalar: 24×24, `currentColor`. */
function icon(paths: ReactNode, defaults: SVGProps<SVGSVGElement> = {}): IconComponent {
  return function Icon({ size = 16, ...props }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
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

export const DownloadIcon = icon(
  <>
    <path d="M12 4v12M7 11l5 5 5-5" />
    <path d="M4 20h16" />
  </>,
  { strokeWidth: 1.8 },
);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />, { strokeWidth: 2.2 });
export const MinusIcon = icon(<path d="M5 12h14" />, { strokeWidth: 2.2 });
export const SearchIcon = icon(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </>,
);
export const EditIcon = icon(
  <>
    <path d="M4 20h4L19 9l-4-4L4 16v4z" />
    <path d="M13 7l4 4" />
  </>,
  { strokeWidth: 1.8 },
);
export const DotsIcon = icon(
  <>
    <circle cx="5" cy="12" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="19" cy="12" r="1.6" />
  </>,
  { fill: 'currentColor', stroke: 'none' },
);
export const CloseIcon = icon(<path d="M6 6l12 12M18 6L6 18" />);
export const FilterIcon = icon(<path d="M4 6h16M7 12h10M10 18h4" />);
export const PercentIcon = icon(
  <>
    <path d="M19 5L5 19" />
    <circle cx="7" cy="7" r="2.5" />
    <circle cx="17" cy="17" r="2.5" />
  </>,
);
export const ImageIcon = icon(
  <>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <circle cx="9.5" cy="9.5" r="1.5" />
    <path d="M20 15l-4.5-4.5L6 20" />
  </>,
  { strokeWidth: 1.6 },
);
