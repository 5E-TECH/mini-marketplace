import { notFound } from 'next/navigation';
import { PhoneIcon, TelegramIcon } from '@/components/icons';
import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { ButtonLink } from '@/components/ui/Button';
import { getT, isLocale, localePath } from '@/i18n';
import { getSiteConfig } from '@/lib/api/site';

/**
 * Vaqtinchalik bosh sahifa: API dan do'kon ma'lumotini oladi (API o'chsa — xato sahifasi).
 * Haqiqiy bosh sahifa (banner, aksiyalar, bloklar) FE-03 kartasida.
 */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  const { shop } = await getSiteConfig(locale);

  return (
    <>
      <SimpleHeader locale={locale} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 px-4 py-10 md:px-8 md:py-16">
        <section className="flex flex-col gap-3 rounded-panel bg-brand p-6 text-white md:p-12">
          <h1 className="font-display text-h1 font-extrabold md:text-4xl md:leading-[44px]">{shop.name}</h1>
          <p className="text-h3 font-display font-bold">{t('home.soon')}</p>
          <p className="max-w-xl text-body text-line">{t('home.soonText')}</p>
        </section>

        {(shop.phone || shop.telegram) && (
          <section className="flex flex-col gap-3">
            <h2 className="font-display text-h2 font-extrabold">{t('home.contacts')}</h2>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              {shop.phone && (
                <ButtonLink href={`tel:${shop.phone}`} variant="outline" icon={<PhoneIcon size={18} />}>
                  {shop.phone}
                </ButtonLink>
              )}
              {shop.telegram && (
                <ButtonLink
                  href={`https://t.me/${shop.telegram}`}
                  variant="outline"
                  icon={<TelegramIcon size={18} />}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  @{shop.telegram}
                </ButtonLink>
              )}
            </div>
            {shop.address && <p className="text-caption text-muted">{shop.address}</p>}
          </section>
        )}

        <ButtonLink href={localePath(locale, '/ui-kit')} variant="secondary" size="md" className="self-start">
          {t('home.uiKit')}
        </ButtonLink>
      </main>
    </>
  );
}
