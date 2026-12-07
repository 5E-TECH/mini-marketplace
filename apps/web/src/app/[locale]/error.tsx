'use client';

import { useRouter } from 'next/navigation';
import { startTransition, useEffect, useSyncExternalStore } from 'react';
import { AlertIcon, OfflineIcon } from '@/components/icons';
import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';

function subscribeOnline(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

/**
 * Sahifa xatosi (API o'chgan, javob bermadi va h.k.): oq ekran o'rniga tushunarli xabar,
 * «Qayta urinish» va bosh sahifaga havola.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const locale = useLocale();
  const t = useT();
  const router = useRouter();
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

  useEffect(() => {
    console.error(error);
  }, [error]);

  const retry = () => {
    startTransition(() => {
      router.refresh();
      reset();
    });
  };

  return (
    <>
      <SimpleHeader locale={locale} />
      <main className="flex-1 pt-10 pb-16 md:pt-14">
        <EmptyState
          as="h1"
          variant="page"
          icon={online ? <AlertIcon size={48} /> : <OfflineIcon size={48} />}
          title={online ? t('error.title') : t('error.offline')}
          text={t('error.text')}
          actions={
            <>
              <Button onClick={retry} block className="sm:w-auto">
                {t('common.retry')}
              </Button>
              <ButtonLink href={localePath(locale)} variant="outline" block className="sm:w-auto">
                {t('error.toHome')}
              </ButtonLink>
            </>
          }
        />
        {error.digest && (
          <p className="mt-6 text-center text-caption text-muted">{t('error.code', { code: error.digest })}</p>
        )}
      </main>
    </>
  );
}
