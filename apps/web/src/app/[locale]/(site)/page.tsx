import { notFound } from 'next/navigation';
import { SearchForm } from '@/components/layout/SearchForm';
import { ButtonLink } from '@/components/ui/Button';
import { getT, isLocale, localePath } from '@/i18n';
import { getSiteConfig } from '@/lib/api/site';

/**
 * Vaqtinchalik bosh sahifa: API dan do'kon ma'lumotini oladi (API o'chsa — xato sahifasi).
 * Haqiqiy bosh sahifa (banner, aksiyalar, bloklar) FE-03 kartasida.
 * Sarlavha, footer (kontaktlar) va aloqa tugmasi — `(site)/layout.tsx`.
 */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  const { shop } = await getSiteConfig(locale);

  return (
    <>
      {/* Mobil: sarlavha ostidagi qidiruv (desktopda sarlavhaning o'zida) */}
      <div className="px-4 py-2 md:hidden">
        <SearchForm locale={locale} label={t('header.searchPlaceholder')} />
      </div>
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 px-4 py-6 md:px-8 md:py-12">
        <section className="flex flex-col gap-3 rounded-panel bg-brand p-6 text-white md:p-12">
          <h1 className="font-display text-h1 font-extrabold md:text-4xl md:leading-[44px]">{shop.name}</h1>
          <p className="font-display text-h3 font-bold">{t('home.soon')}</p>
          <p className="max-w-xl text-body text-line">{t('home.soonText')}</p>
        </section>

        <ButtonLink href={localePath(locale, '/ui-kit')} variant="secondary" size="md" className="self-start">
          {t('home.uiKit')}
        </ButtonLink>
      </main>
    </>
  );
}
