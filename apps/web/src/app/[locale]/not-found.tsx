'use client';

import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';

/** 404: noto'g'ri havola, o'chirilgan mahsulot yoki noma'lum til (/en). «Hozir aksiyada» bloki FE-11 da. */
export default function NotFound() {
  const locale = useLocale();
  const t = useT();
  return (
    <>
      <SimpleHeader locale={locale} />
      <main className="flex-1 pt-10 pb-16 md:pt-20">
        <EmptyState
          as="h1"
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
