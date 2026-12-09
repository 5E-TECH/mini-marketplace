import type { ReactNode, SVGProps } from 'react';

/* Muharrir ikonkalari: asboblar paneli — maket AdminProduct, sayt ko'rinishi — apps/web `components/icons`. */

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 18, children, ...props }: IconProps & { children: ReactNode }) {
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
      {...props}
    >
      {children}
    </svg>
  );
}

const icon = (paths: ReactNode, defaults: Partial<IconProps> = {}) =>
  function Icon(props: IconProps) {
    return (
      <Svg {...defaults} {...props}>
        {paths}
      </Svg>
    );
  };

export const AlignLeftIcon = icon(<path d="M4 6h16M4 10h10M4 14h16M4 18h10" />);
export const AlignCenterIcon = icon(<path d="M4 6h16M7 10h10M4 14h16M7 18h10" />);
export const AlignRightIcon = icon(<path d="M4 6h16M10 10h10M4 14h16M10 18h10" />);
export const BulletListIcon = icon(
  <>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4.5" cy="6" r="1" />
    <circle cx="4.5" cy="12" r="1" />
    <circle cx="4.5" cy="18" r="1" />
  </>,
);
export const OrderedListIcon = icon(<path d="M10 6h10M10 12h10M10 18h10M4 5h1.5v4M4 9h3M4 15h3l-3 4h3" />);
export const QuoteIcon = icon(<path d="M5 5v14M10 8h10M10 12h10M10 16h6" />);
export const CalloutIcon = icon(
  <>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M12 9v4M12 16h.01" />
  </>,
);
export const DetailsIcon = icon(
  <>
    <path d="M4 6h16M4 12h16M4 18h16" />
    <path d="M17 4.5l1.5 1.5L20 4.5" />
  </>,
);
export const RuleIcon = icon(<path d="M3 12h18" />);
export const TableIcon = icon(
  <>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 10h18M3 15h18M10 4v16" />
  </>,
);
export const ImageIcon = icon(
  <>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="10" r="2" />
    <path d="M21 16l-5-5-9 9" />
  </>,
);
export const VideoIcon = icon(
  <>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M10 9l5 3-5 3z" />
  </>,
);
export const ButtonIcon = icon(
  <>
    <rect x="3" y="7" width="18" height="10" rx="5" />
    <path d="M8 12h8" />
  </>,
);
export const LinkIcon = icon(
  <>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </>,
);
export const TemplatesIcon = icon(
  <>
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M8 8h8M8 12h8M8 16h4" />
  </>,
);
export const UndoIcon = icon(
  <>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
  </>,
);
export const RedoIcon = icon(
  <>
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H10a6 6 0 0 0 0 12h3" />
  </>,
);
export const DesktopIcon = icon(
  <>
    <rect x="3" y="4" width="18" height="12" rx="1.5" />
    <path d="M8 20h8M12 16v4" />
  </>,
);
export const PhoneFrameIcon = icon(
  <>
    <rect x="7" y="2" width="10" height="20" rx="2" />
    <path d="M11 18h2" />
  </>,
);
/** `color` — faqat pastki chiziq (tanlangan fon rangi); ikonkaning o'zi matn rangida */
export const MarkerIcon = ({ color, ...props }: IconProps) => (
  <Svg {...props}>
    <path d="M9 11l6-6 4 4-6 6z" />
    <path d="M9 11l-4 4v3h3l4-4" />
    <path d="M3 21h18" stroke={color ?? '#E8B33A'} strokeWidth={3} />
  </Svg>
);
export const ChevronIcon = icon(<path d="M6 9l6 6 6-6" />, { strokeWidth: 2, size: 14 });
export const TrashIcon = icon(
  <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />,
);
export const EditIcon = icon(<path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />);
export const ArrowLeftIcon = icon(<path d="M15 6l-6 6 6 6" />);
export const ArrowRightIcon = icon(<path d="M9 6l6 6-6 6" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const CopyIcon = icon(
  <>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </>,
);
export const UnlinkIcon = icon(
  <>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7" />
    <path d="M4 4l16 16" />
  </>,
);

// --- Sayt ikonkalari (apps/web/src/components/icons) --------------------------------------

export const SiteInfoIcon = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </>,
  { strokeWidth: 2 },
);
export const SiteAlertIcon = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v6M12 16h.01" />
  </>,
  { strokeWidth: 2 },
);
export const SiteChevronDownIcon = icon(<path d="M6 9l6 6 6-6" />, { strokeWidth: 2 });
export const SiteTelegramIcon = icon(
  <>
    <path d="M22 2L11 13" />
    <path d="M22 2l-7 20-4-9-9-4 20-7z" />
  </>,
  { strokeLinecap: 'butt' },
);
export const SitePhoneIcon = icon(
  <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  { strokeLinecap: 'butt' },
);
export const SiteWhatsappIcon = icon(
  <>
    <path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20z" />
    <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5z" />
  </>,
  { strokeLinecap: 'butt' },
);
export const SitePlayIcon = icon(<path d="M8 5.5v13l11-6.5-11-6.5z" />, { strokeWidth: 1.5, fill: 'currentColor' });
export const SiteInstagramIcon = icon(
  <>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" />
  </>,
);
