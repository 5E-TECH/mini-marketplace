import type { Locale } from '@/i18n/config';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { Logo } from '@/components/ui/Logo';

/**
 * Vaqtinchalik sarlavha: logotip va til almashtirish.
 * To'liq header (menyu, qidiruv, savat) FE-02 kartasida shu joyga qo'yiladi.
 * z-30 — `SiteHeader` dagidek: 404 dagi qidiruv takliflarining xira foni (z-21) sarlavhani yopmaydi.
 * Til — ixcham «UZ · RU» (~85 px, `SiteHeader` desktopidagi kabi): 360 px telefonda logotip to'liq 28 px,
 * 320 px da ham 20 px brend minimumidan katta (~23 px). To'liq «Oʻzbekcha | Русский» (~190 px) yonida
 * 360 px da logotip 16 px gacha qisqarardi.
 */
export function SimpleHeader({ locale }: { locale: Locale }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line-soft bg-white pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 md:h-[72px] md:px-8">
        <Logo locale={locale} logoClassName="md:h-6" />
        <LanguageSwitcher variant="compact" />
      </div>
    </header>
  );
}
