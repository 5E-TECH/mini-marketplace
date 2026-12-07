import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';

/**
 * 404 sahifasining mazmuni. Ikki joyda ishlatiladi: `[locale]/not-found.tsx` (sahifa `notFound()` chaqirsa)
 * va `global-not-found.tsx` (hech qaysi yo'lga mos kelmagan manzil). «Hozir aksiyada» bloki — FE-11 da.
 * I18nProvider ichida chiziladi (til tanlagich uchun).
 */
export function NotFoundView({ locale, t }: { locale: Locale; t: Translate }) {
  return (
    <>
      <SimpleHeader locale={locale} />
      <main className="flex-1 pt-10 pb-16 md:pt-14">
        <EmptyState
          as="h1"
          variant="page"
          icon={
            <span className="font-display text-[56px] font-extrabold tracking-[-0.04em] text-brand md:text-[80px]">
              404
            </span>
          }
          title={t('notFound.title')}
          text={t('notFound.text')}
          actions={
            <>
              <ButtonLink href={localePath(locale, '/catalog')} block className="sm:w-auto">
                {t('notFound.toCatalog')}
              </ButtonLink>
              <ButtonLink href={localePath(locale)} variant="outline" block className="sm:w-auto">
                {t('notFound.toHome')}
              </ButtonLink>
            </>
          }
        />
      </main>
    </>
  );
}
