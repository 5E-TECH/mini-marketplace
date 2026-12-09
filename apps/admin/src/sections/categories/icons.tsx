import type { ReactNode, SVGProps } from 'react';
import type { IconComponent, IconProps } from '@/components/icons';

/** Maketdagi (AdminCategories) ikonkalar: 24×24, `currentColor`. */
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

/** Sudrash dastasi (6 nuqta) */
export const GripIcon = icon(
  <>
    <circle cx="9" cy="6" r="1.5" />
    <circle cx="15" cy="6" r="1.5" />
    <circle cx="9" cy="12" r="1.5" />
    <circle cx="15" cy="12" r="1.5" />
    <circle cx="9" cy="18" r="1.5" />
    <circle cx="15" cy="18" r="1.5" />
  </>,
  { fill: 'currentColor', stroke: 'none' },
);

/** Standart kategoriya ikonkasi (rasm yuklanmagan) */
export const LayersIcon = icon(
  <>
    <path d="M3 7l9-4 9 4-9 4-9-4z" />
    <path d="M3 12l9 4 9-4" />
  </>,
);

export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />, { strokeWidth: 2.2 });
export const ArrowUpIcon = icon(<path d="M12 19V5M6 11l6-6 6 6" />, { strokeWidth: 2 });
export const ArrowDownIcon = icon(<path d="M12 5v14M6 13l6 6 6-6" />, { strokeWidth: 2 });
export const TrashIcon = icon(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />);
export const CloseIcon = icon(<path d="M6 6l12 12M18 6L6 18" />, { strokeWidth: 2 });
