import type { ReactNode, SVGProps } from 'react';

/** Maketdagi (docs/design/AdminSidebar.dc.html) chiziqli ikonkalar: 24×24, `currentColor`. */
export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };
export type IconComponent = (props: IconProps) => ReactNode;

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

export const DashboardIcon = icon(
  <>
    <rect x="3" y="3" width="7" height="9" rx="1.5" />
    <rect x="14" y="3" width="7" height="5" rx="1.5" />
    <rect x="14" y="12" width="7" height="9" rx="1.5" />
    <rect x="3" y="16" width="7" height="5" rx="1.5" />
  </>,
);

export const ProductsIcon = icon(
  <>
    <path d="M5 8h14l-1 12H6L5 8z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </>,
  { strokeLinejoin: 'round' },
);

export const CategoriesIcon = icon(
  <>
    <path d="M3 7l9-4 9 4-9 4-9-4z" />
    <path d="M3 12l9 4 9-4M3 17l9 4 9-4" />
  </>,
  { strokeLinejoin: 'round' },
);

export const PromotionsIcon = icon(
  <>
    <path d="M19 5L5 19" />
    <circle cx="7" cy="7" r="2.5" />
    <circle cx="17" cy="17" r="2.5" />
  </>,
  { strokeLinecap: 'round' },
);

export const OrdersIcon = icon(
  <>
    <path d="M4 4h16v16H4z" />
    <path d="M8 9h8M8 13h8M8 17h5" />
  </>,
  { strokeLinejoin: 'round' },
);

export const BannersIcon = icon(
  <>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="9" cy="10" r="1.5" />
    <path d="M21 15l-5-4-8 8" />
  </>,
  { strokeLinejoin: 'round' },
);

export const PagesIcon = icon(
  <>
    <path d="M6 3h9l4 4v14H6z" />
    <path d="M14 3v5h5M9 13h7M9 17h5" />
  </>,
  { strokeLinejoin: 'round' },
);

export const LinksIcon = icon(
  <>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </>,
  { strokeLinecap: 'round' },
);

export const SettingsIcon = icon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />
  </>,
);

export const LogIcon = icon(
  <>
    <path d="M12 8v4l3 2" />
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5" />
    <path d="M3.5 4v4.5H8" />
  </>,
  { strokeLinecap: 'round' },
);

export const BellIcon = icon(
  <>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2z" />
    <path d="M10 21h4" />
  </>,
  { strokeLinecap: 'round', strokeLinejoin: 'round' },
);

export const MoreIcon = icon(<path d="M5 12h.01M12 12h.01M19 12h.01" />, { strokeWidth: 2, strokeLinecap: 'round' });

export const ChevronRightIcon = icon(<path d="M9 6l6 6-6 6" />, {
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
});

export const LogoutIcon = icon(
  <>
    <path d="M15 4h4v16h-4" />
    <path d="M10 8l-4 4 4 4M6 12h10" />
  </>,
  { strokeLinecap: 'round', strokeLinejoin: 'round' },
);

export const InfoIcon = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </>,
  { strokeWidth: 2, strokeLinecap: 'round' },
);
