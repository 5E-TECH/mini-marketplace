import type { ReactNode } from 'react';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { getCachedMenuCategories, getCachedPromotions, getMenuCategories, getPromotions } from '@/lib/api/catalog';
import { getCachedSiteConfig, getSiteConfig } from '@/lib/api/site';
import type { MenuCategory, PromotionsList } from '@/lib/api/types';
import { AnnouncementBar } from './AnnouncementBar';
import { FloatingContact } from './FloatingContact';
import type { MenuPromo } from './MobileMenu';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

/**
 * Oddiy sahifalar qobig'i: e'lon satri, sarlavha, footer va suzuvchi aloqa tugmasi. `(site)/layout.tsx` va sayt
 * guruhidan tashqaridagi 404 sahifasi (`notFoundPage`: mos yo'li yo'q manzil va yo'q buyurtma sahifasi, Desktop404) —
 * hammasida bir xil.
 *
 * Sozlamalar olinmasa — xato tashlanadi (layout'da — `[locale]/error.tsx`). Kategoriyalar yoki aksiyalar olinmasa,
 * sahifa baribir ochiladi: menyu shu qismlarsiz chiqadi.
 *
 * `cached` — sayt guruhidan tashqaridagi 404: ma'lumot har so'rovda emas, 60 s keshdan (`NOT_FOUND_REVALIDATE`).
 */
export async function SiteShell({
  locale,
  children,
  cached = false,
}: {
  locale: Locale;
  children: ReactNode;
  cached?: boolean;
}) {
  const t = getT(locale);
  const api = cached ? CACHED_SOURCE : LIVE_SOURCE;

  const [config, categories, promotions] = await Promise.all([
    api.config(locale),
    api.categories(locale).catch((error: unknown): MenuCategory[] => {
      console.error('[layout] Kategoriyalar olinmadi:', error);
      return [];
    }),
    api.promotions(locale).catch((error: unknown): PromotionsList | null => {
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

/** Sayt sahifalari — har so'rovda yangi (`no-store`, sabab — `getSiteConfig` izohida) */
const LIVE_SOURCE = { config: getSiteConfig, categories: getMenuCategories, promotions: getPromotions };
/** Mos yo'li yo'q manzil 404 i — 60 s keshdan */
const CACHED_SOURCE = {
  config: getCachedSiteConfig,
  categories: getCachedMenuCategories,
  promotions: getCachedPromotions,
};

/** Menyudagi «Aksiyalar» kartasi: faol aksiyalar nomlari va eng katta foizli chegirma belgisi */
function menuPromo(promotions: PromotionsList | null): MenuPromo | null {
  const active = promotions?.active ?? [];
  if (!active.length) return null;
  const best = active.reduce((top, item) =>
    item.type === 'PERCENT' && (top.type !== 'PERCENT' || item.value > top.value) ? item : top,
  );
  return { names: active.map((item) => item.name).join(' · '), badge: best.badge || null };
}
