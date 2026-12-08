'use client';

import { ErrorState } from '@/components/feedback/ErrorState';
import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { useLocale } from '@/i18n/provider';

/**
 * Til ichidagi eng yuqori xato chegarasi: sayt qobig'ining o'zi (sozlamalar, menyu) olinmasa yoki buyurtma sahifasi
 * yiqilsa. Sayt sarlavhasi yo'q — oddiy sarlavha bilan. Sayt sahifalari xatosi — `(site)/error.tsx`.
 */
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const locale = useLocale();
  return (
    <>
      <SimpleHeader locale={locale} />
      <main className="flex-1 pt-10 pb-16 md:pt-14">
        <ErrorState error={error} retry={retry} />
      </main>
    </>
  );
}
