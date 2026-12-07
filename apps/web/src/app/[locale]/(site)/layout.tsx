import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AnnouncementBar } from '@/components/layout/AnnouncementBar';
import { FloatingContact } from '@/components/layout/FloatingContact';
import type { MenuPromo } from '@/components/layout/MobileMenu';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { getT, isLocale } from '@/i18n';
import { getMenuCategories, getPromotions } from '@/lib/api/catalog';
import { getSiteConfig } from '@/lib/api/site';
import type { MenuCategory, PromotionsList } from '@/lib/api/types';

/**
 * Oddiy sahifalar qobig'i: e'lon satri, sarlavha, footer va suzuvchi aloqa tugmasi.
 * Reklama buyurtma sahifasi (FE-08) bu guruhdan tashqarida — u yerda menyu, qidiruv va savat yo'q.
 *
 * Sozlamalar olinmasa — xato sahifasi (`[locale]/error.tsx`). Kategoriyalar yoki aksiyalar olinmasa,
 * sahifa baribir ochiladi: menyu shu qismlarsiz chiqadi.
 */
export default async function SiteLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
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
