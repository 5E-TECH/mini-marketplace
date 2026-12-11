import type { Locale } from '@/i18n/config';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { Logo } from '@/components/ui/Logo';

/**
 * Vaqtinchalik sarlavha: logotip va til almashtirish.
 * To'liq header (menyu, qidiruv, savat) FE-02 kartasida shu joyga qo'yiladi.
 * z-30 — `SiteHeader` dagidek: 404 dagi qidiruv takliflarining xira foni (z-21) sarlavhani yopmaydi.
 * Oraliq 8 px: 390 px telefonda til tugmalari yonida logotip ~160 px (balandligi 20 px — brend minimumi) qoladi.
 */
export function SimpleHeader({ locale }: { locale: Locale }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line-soft bg-white pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-2 px-4 md:h-[72px] md:px-8">
        <Logo locale={locale} logoClassName="md:h-6" />
        <LanguageSwitcher />
      </div>
    </header>
  );
}
