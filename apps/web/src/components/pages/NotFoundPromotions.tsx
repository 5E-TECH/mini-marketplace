import { SectionHeader } from '@/components/home/SectionHeader';
import { ProductCard } from '@/components/ui/ProductCard';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import { apiFetch } from '@/lib/api/client';
import type { ProductCardData, ProductList } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { isSaleActive } from '@/lib/sale';

/** Blokdagi kartochkalar soni (Desktop404: bitta qator) va API dan olinadigani (tugagan/muddati o'tgani chiqarib tashlanadi) */
export const NOT_FOUND_PRODUCTS = 4;
const FETCH_SIZE = 12;
const PROMOTIONS_REVALIDATE = 60;
/** Mobil — 156 px kartochkalar gorizontal qatorda, desktop — 3–4 ustun */
const SIZES = '(min-width: 1200px) 290px, (min-width: 900px) 33vw, 156px';

/** Chegirmasi amaldagi, buyurtma qilsa bo'ladigan mahsulotlar — eng katta chegirma birinchi (API `sort=discount`) */
export function pickSaleProducts(items: ProductCardData[], now: number = Date.now()): ProductCardData[] {
  return items.filter((item) => isSaleActive(item, now) && item.availability.canOrder).slice(0, NOT_FOUND_PRODUCTS);
}

/**
 * 404 dagi «Hozir aksiyada»: mijoz boshi berk ko'chada qolmaydi (reklamadan o'chirilgan mahsulotga kelgan bo'lsa ham).
 * Aksiyada mahsulot yo'q yoki API javob bermasa — blok chiqmaydi.
 */
export async function NotFoundPromotions({ locale }: { locale: Locale }) {
  // 60 s kesh: har qanday noma'lum manzil (bot tekshiruvlari: /wp-login.php, /.env) API'ga borib qolmasin.
  // Muddati o'tgan chegirma baribir chiqmaydi (`pickSaleProducts`)
  const list = await apiFetch<ProductList>('/catalog/products', {
    locale,
    query: { onSale: true, sort: 'discount', pageSize: FETCH_SIZE },
    next: { revalidate: PROMOTIONS_REVALIDATE },
  }).catch((error: unknown) => {
    console.error('[404] Aksiyadagi mahsulotlar olinmadi:', error);
    return null;
  });
  const products = list ? pickSaleProducts(list.items) : [];
  if (!products.length) return null;
  const t = getT(locale);

  return (
    <section aria-labelledby="not-found-sale" className="mx-auto mt-12 w-full max-w-[1280px] md:mt-16 md:px-8">
      <SectionHeader
        id="not-found-sale"
        title={t('notFound.onSale')}
        href={localePath(locale, '/promotions')}
        mobileLabel={t('home.allPromotionsShort')}
        desktopLabel={t('home.allPromotions')}
        className="px-4 md:px-0"
      />
      <ul className="relative flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 scrollbar-none md:grid md:snap-none md:grid-cols-3 md:gap-x-5 md:gap-y-7 md:overflow-visible md:px-0 lg:grid-cols-4">
        {products.map((product, index) => (
          // Desktopda bitta qator: md — 3 ta, lg — 4 ta
          <li
            key={product.id}
            className={cn('w-[156px] shrink-0 snap-start md:w-auto', index === 3 && 'md:max-lg:hidden')}
          >
            <ProductCard product={product} locale={locale} sizes={SIZES} />
          </li>
        ))}
      </ul>
    </section>
  );
}
