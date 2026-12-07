import { RefreshOnExpiry } from '@/components/home/RefreshOnExpiry';
import { ProductCard } from '@/components/ui/ProductCard';
import { ProductCardSkeleton, Skeleton } from '@/components/ui/Skeleton';
import type { Locale } from '@/i18n/config';
import { getSimilarProducts } from '@/lib/api/product';
import { cn } from '@/lib/cn';
import { nextExpiry } from '@/lib/sale';

/** Mobil — 156 px kartochkalar qatori, desktop — 3–4 ustun (≤ 290 px) */
const SIZES = '(min-width: 1200px) 290px, (min-width: 900px) 33vw, 156px';

/**
 * `relative` — kartochkadagi `sr-only` (absolute) matnlar qator ichida qolsin: aks holda ular `overflow-x-auto`
 * dan chiqib, mobil sahifani kengaytiradi (gorizontal siljish).
 */
const listClass =
  "relative -my-1 flex snap-x snap-mandatory scroll-pl-4 gap-3 overflow-x-auto overscroll-x-contain py-1 pl-4 scrollbar-none after:w-1 after:shrink-0 after:content-[''] md:my-0 md:grid md:grid-cols-3 md:gap-x-5 md:gap-y-7 md:overflow-visible md:p-0 md:after:content-none lg:grid-cols-4";

const itemClass = (index: number) =>
  cn(
    'w-[156px] shrink-0 snap-start md:w-auto',
    // Desktopda bitta qator: md — 3 ta, lg — 4 ta
    index === 3 && 'md:max-lg:hidden',
    index >= 4 && 'md:hidden',
  );

/**
 * «Sizga yoqishi mumkin»: shu kategoriyadan, mahsulotning o'zisiz (API chiqarib tashlaydi, bu yerda ham
 * tekshiriladi). Mobil — barmoq bilan suriladigan qator, desktop — bitta qator. Bo'sh yoki xato — blok yo'q.
 */
export async function SimilarProducts({
  locale,
  slug,
  productId,
  title,
}: {
  locale: Locale;
  slug: string;
  productId: number;
  title: string;
}) {
  const items = await getSimilarProducts(locale, slug).catch((error: unknown) => {
    console.error('[product] similar:', error);
    return [];
  });
  const list = items.filter((item) => item.id !== productId);
  if (!list.length) return null;
  const now = Date.now();

  return (
    <section aria-labelledby="product-similar">
      <h2
        id="product-similar"
        className="mb-3.5 px-4 font-display text-h2 font-extrabold md:mb-[18px] md:px-0 md:text-[28px] md:leading-[34px]"
      >
        {title}
      </h2>
      <ul className={listClass}>
        {list.map((product, index) => (
          <li key={product.id} className={itemClass(index)}>
            <ProductCard product={product} locale={locale} sizes={SIZES} />
          </li>
        ))}
      </ul>
      <RefreshOnExpiry
        at={nextExpiry(
          list.map((product) => product.saleEndsAt),
          now,
        )}
        renderedAt={now}
      />
    </section>
  );
}

/**
 * Yuklanish paytida — kartochkalar o'rnida kulrang bloklar. JS o'chiq bo'lsa (oqimdagi blok almashmaydi)
 * skeleton umuman ko'rinmaydi: `scripting: none`.
 */
export function SimilarProductsSkeleton() {
  return (
    <div aria-hidden="true" className="[@media(scripting:none)]:hidden">
      <Skeleton className="mx-4 mb-3.5 h-[26px] w-1/2 rounded-lg md:mx-0 md:mb-[18px] md:h-[34px] md:w-1/4" />
      <div className={listClass}>
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className={itemClass(index)}>
            <ProductCardSkeleton />
          </div>
        ))}
      </div>
    </div>
  );
}
