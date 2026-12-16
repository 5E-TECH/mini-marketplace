'use client';

import { SimpleErrorPage } from '@/components/feedback/SimpleErrorPage';

/**
 * Til ichidagi eng yuqori xato chegarasi: sayt qobig'ining o'zi (sozlamalar, menyu) olinmasa yoki buyurtma sahifasi
 * kutilmaganda yiqilsa. Sayt sarlavhasi yo'q — oddiy sarlavha bilan. Sayt sahifalari xatosi — `(site)/error.tsx`.
 * Buyurtma sahifasining API xatosi bu yerga kelmaydi: sahifa uni o'zi chizadi (`OrderPageError`, HTML da).
 */
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <SimpleErrorPage error={error} retry={retry} />;
}
