import Link from 'next/link';
import { localePath, type Locale } from '@/i18n/config';
import { cn } from '@/lib/cn';
import { TarvuzLogo } from './TarvuzLogo';

interface LogoProps {
  locale: Locale;
  /** Havola (bosish maydoni kamida 44 px balandlikda) */
  className?: string;
  /** Logotip balandligi, standart `h-7` (28 px); kenglik nisbatdan */
  logoClassName?: string;
  /** To'q fonda (footer) */
  onDark?: boolean;
  onClick?: () => void;
}

/** «Tarvuz market» logotipi — bosh sahifaga havola. Havolaning nomi logotipdan: «Tarvuz market». */
export function Logo({ locale, className, logoClassName, onDark, onClick }: LogoProps) {
  return (
    <Link
      href={localePath(locale)}
      onClick={onClick}
      className={cn('inline-flex min-h-11 min-w-0 items-center no-underline', className)}
    >
      <TarvuzLogo onDark={onDark} className={logoClassName} />
    </Link>
  );
}
