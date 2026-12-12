import type { ReactNode } from 'react';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { getMenuCategories, getPromotions } from '@/lib/api/catalog';
import { getSiteConfig } from '@/lib/api/site';
import type { MenuCategory, PromotionsList } from '@/lib/api/types';
import { AnnouncementBar } from './AnnouncementBar';
import { FloatingContact } from './FloatingContact';
import type { MenuPromo } from './MobileMenu';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

/**
 * Oddiy sahifalar qobig'i: e'lon satri, sarlavha, footer va suzuvchi aloqa tugmasi. `(site)/layout.tsx` va mos yo'li
 * yo'q manzil 404 sahifasi (`app/global-not-found.tsx`, Desktop404) — ikkalasida bir xil.
 *
 * Sozlamalar olinmasa — xato tashlanadi (layout'da — `[locale]/error.tsx`). Kategoriyalar yoki aksiyalar olinmasa,
 * sahifa baribir ochiladi: menyu shu qismlarsiz chiqadi.
 */
export async function SiteShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  const t = getT(locale);

  const [config, categories, promotions] = await Promise.all([
    getSiteConfig(locale),
    getMenuCategories(locale).catch((error: unknown): MenuCategory[] => {
      console.error('[layout] Kategoriyalar olinmadi:', error);
      return [];
    }),
    getPromotions(locale).catch((error: unknown): PromotionsList | null => {
      console.error('[layout] Aksiyalar olinmadi:', error);
      return null;
    }),
  ]);
  const promo = menuPromo(promotions);

  return (
    <>
      <AnnouncementBar announcement={config.announcement} locale={locale} />
      <SiteHeader
        locale={locale}
        t={t}
        categories={categories}
        promo={promo}
        pages={config.footerPages}
        shop={config.shop}
      />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter
        locale={locale}
        t={t}
        shop={config.shop}
        categories={categories}
        pages={config.footerPages}
        showPromotions={promo !== null}
      />
      <FloatingContact shop={config.shop} t={t} />
    </>
  );
}

/** Menyudagi «Aksiyalar» kartasi: faol aksiyalar nomlari va eng katta foizli chegirma belgisi */
function menuPromo(promotions: PromotionsList | null): MenuPromo | null {
  const active = promotions?.active ?? [];
  if (!active.length) return null;
  const best = active.reduce((top, item) =>
    item.type === 'PERCENT' && (top.type !== 'PERCENT' || item.value > top.value) ? item : top,
  );
  return { names: active.map((item) => item.name).join(' · '), badge: best.badge || null };
}
