import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 24, children, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export const ImageIcon = (props: IconProps) => (
  <Svg strokeWidth={1.5} strokeLinejoin="round" {...props}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="10" r="2" />
    <path d="M21 16l-5-5-9 9" />
  </Svg>
);

export const BagIcon = (props: IconProps) => (
  <Svg strokeWidth={1.5} strokeLinejoin="round" {...props}>
    <path d="M5 8h14l-1 12H6L5 8z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </Svg>
);

export const SearchIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </Svg>
);

export const CloseIcon = (props: IconProps) => (
  <Svg strokeWidth={2.2} strokeLinecap="round" {...props}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);

export const ChevronLeftIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M15 6l-6 6 6 6" />
  </Svg>
);

export const CheckIcon = (props: IconProps) => (
  <Svg strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M5 12l5 5 9-10" />
  </Svg>
);

export const CopyIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} {...props}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h8" />
  </Svg>
);

export const AlertIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v6M12 16h.01" />
  </Svg>
);

export const OfflineIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" {...props}>
    <path d="M2 8.5a15 15 0 0 1 20 0M5 12a10.5 10.5 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0" />
    <path d="M3 3l18 18" />
  </Svg>
);

export const TelegramIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinejoin="round" {...props}>
    <path d="M22 2L11 13" />
    <path d="M22 2l-7 20-4-9-9-4 20-7z" />
  </Svg>
);

export const PhoneIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinejoin="round" {...props}>
    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
  </Svg>
);

export const MenuIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" {...props}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
);

export const ChevronDownIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M6 9l6 6 6-6" />
  </Svg>
);

export const ChevronRightIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
);

/** Aksiyalar belgisi (%) */
export const PercentIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" {...props}>
    <path d="M19 5L5 19" />
    <circle cx="7" cy="7" r="2.5" />
    <circle cx="17" cy="17" r="2.5" />
  </Svg>
);

export const InstagramIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} {...props}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" />
  </Svg>
);

export const FacebookIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M15 3h-2a4 4 0 0 0-4 4v3H7v4h2v7h4v-7h3l1-4h-4V7a1 1 0 0 1 1-1h2z" />
  </Svg>
);

export const YoutubeIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinejoin="round" {...props}>
    <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
    <path d="M10 9.5v5l4.5-2.5z" fill="currentColor" />
  </Svg>
);

export const TiktokIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" />
    <path d="M14 3a5 5 0 0 0 5 5" />
  </Svg>
);

/** Aksiya taymeri */
export const ClockIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
);

/** «Tez orada» aksiyasi (boshlanish sanasi) */
export const CalendarIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" {...props}>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </Svg>
);

/** Manzil belgisi (Aloqa: «Xaritada ochish») */
export const MapPinIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinejoin="round" {...props}>
    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </Svg>
);

/** Ma'lumot belgisi (eslatma bloki) */
export const InfoIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </Svg>
);

/** Xaritadagi do'kon nuqtasi: to'ldirilgan, ranglari class orqali (`fill-sale stroke-white`) */
export const MapMarkerIcon = ({ size = 34, ...props }: IconProps) => (
  <svg width={size} height={(size * 40) / 34} viewBox="0 0 24 28" aria-hidden="true" focusable="false" {...props}>
    <path d="M12 27s-9-8.3-9-15A9 9 0 0 1 21 12c0 6.7-9 15-9 15z" strokeWidth={2} />
    <circle cx="12" cy="12" r="3.2" className="fill-white stroke-none" />
  </svg>
);

/** Yetkazib berish (afzalliklar) */
export const TruckIcon = (props: IconProps) => (
  <Svg strokeWidth={1.7} strokeLinejoin="round" {...props}>
    <path d="M3 6h11v10H3z" />
    <path d="M14 9h4l3 3v4h-7" />
    <circle cx="7" cy="17" r="2" />
    <circle cx="17" cy="17" r="2" />
  </Svg>
);

/** Qalqon va belgi — «Koʻrib, keyin toʻlaysiz» */
export const ShieldCheckIcon = (props: IconProps) => (
  <Svg strokeWidth={1.7} strokeLinejoin="round" {...props}>
    <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z" />
    <path d="M9 12l2 2 4-4" />
  </Svg>
);

/** Ikonkasi yuklanmagan kategoriya uchun umumiy belgi */
export const CategoryIcon = (props: IconProps) => (
  <Svg strokeWidth={1.6} strokeLinejoin="round" {...props}>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  </Svg>
);

/** Filtr (katalog) */
export const FilterIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" {...props}>
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </Svg>
);

/* Mahsulot sahifasi (FE-07) */

export const MinusIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" {...props}>
    <path d="M5 12h14" />
  </Svg>
);

export const PlusIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" {...props}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

/** Videoni ijro etish (to'ldirilgan uchburchak) */
export const PlayIcon = (props: IconProps) => (
  <Svg strokeWidth={1.5} strokeLinejoin="round" fill="currentColor" {...props}>
    <path d="M8 5.5v13l11-6.5-11-6.5z" />
  </Svg>
);

export const ZoomInIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5M11 8v6M8 11h6" />
  </Svg>
);

export const ZoomOutIcon = (props: IconProps) => (
  <Svg strokeWidth={2} strokeLinecap="round" {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5M8 11h6" />
  </Svg>
);

export const WhatsappIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinejoin="round" {...props}>
    <path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20z" />
    <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5z" />
  </Svg>
);

/** Quti — «Ko'rib, keyin to'laysiz» (buyurtma sahifasi afzalliklari, FE-08) */
export const BoxIcon = (props: IconProps) => (
  <Svg strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M3 7l9-4 9 4v10l-9 4-9-4z" />
    <path d="M3 7l9 4 9-4M12 11v10" />
  </Svg>
);

/** Aylana strelkalar — almashtirish/qaytarish (FE-08) */
export const ExchangeIcon = (props: IconProps) => (
  <Svg strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M20 11a8 8 0 0 0-14-5L4 8" />
    <path d="M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 14 5l2-2" />
  </Svg>
);

/** Savatdan o'chirish (FE-10) */
export const TrashIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Svg>
);

/** Ulashish — mobil «Ulashish» tugmasi (FE-09, Product maketi sarlavhasidagi belgi) */
export const ShareIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} {...props}>
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
  </Svg>
);

/** Havola (zanjir) — «Havolani nusxalash» (FE-09) */
export const LinkIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" {...props}>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Svg>
);

/** QR-kod (FE-09) */
export const QrIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinejoin="round" {...props}>
    <rect x="4" y="4" width="6" height="6" rx="1" />
    <rect x="14" y="4" width="6" height="6" rx="1" />
    <rect x="4" y="14" width="6" height="6" rx="1" />
    <path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h1M20 14v1" />
  </Svg>
);

/** Yuklab olish — «QR-kodni yuklab olish» (FE-09) */
export const DownloadIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M12 4v11M7 10l5 5 5-5" />
    <path d="M5 19h14" />
  </Svg>
);

/** Boshqa ilovalar (tizimning ulashish oynasi) — FE-09 */
export const UploadIcon = (props: IconProps) => (
  <Svg strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M12 3v12M7 8l5-5 5 5" />
    <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
  </Svg>
);
