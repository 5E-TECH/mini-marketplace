import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { OrderThanks } from '@/components/order-page/OrderThanks';
import { getT, isLocale } from '@/i18n';
import { getOrderPage, getOrderThankYou } from '@/lib/order-page/load';
import { ORDER_TOKEN, ORDER_TOKEN_PARAM, orderPath } from '@/lib/order-page/paths';

type Params = Promise<{ locale: string; slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  // `alternates: {}` — ildiz layout'dagi kanonik (bosh sahifa) va hreflang meros qolmasin
  return {
    title: getT(locale)('orderPage.success.metaTitle'),
    robots: { index: false, follow: false },
    alternates: {},
  };
}

/**
 * Rahmat sahifasi (FE-08, TZ 4.1): `/uz/order/<slug>/success?t=<token>` — o'z manzili bor, yangilansa ham ochiladi.
 * Buyurtma ma'lumoti tokendan (`GET /orders/thank-you/:token`) — so'rovda bir marta: API birinchi ochilishni belgilab
 * qo'yadi, keyingilarida `alreadySent: true` — Pixel Purchase qayta ketmaydi, yangi buyurtma yaratilmaydi (TC6).
 * Token yo'q, noto'g'ri yoki eskirgan — buyurtma sahifasiga.
 */
export default async function OrderSuccessPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const token = (await searchParams)[ORDER_TOKEN_PARAM];
  if (typeof token !== 'string' || !ORDER_TOKEN.test(token)) redirect(orderPath(locale, slug));

  const [thanks, page] = await Promise.all([
    getOrderThankYou(token),
    // Rasm, nom va aloqa uchun — olinmasa ham rahmat sahifasi chiqadi
    getOrderPage(locale, slug).catch(() => null),
  ]);
  if (!thanks) redirect(orderPath(locale, slug));

  return <OrderThanks locale={locale} thanks={thanks} page={page} />;
}
