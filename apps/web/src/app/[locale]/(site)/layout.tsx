import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { SiteShell } from '@/components/layout/SiteShell';
import { isLocale } from '@/i18n';

/**
 * Oddiy sahifalar qobig'i (`SiteShell`): e'lon satri, sarlavha, footer va suzuvchi aloqa tugmasi.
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
  return <SiteShell locale={locale}>{children}</SiteShell>;
}
