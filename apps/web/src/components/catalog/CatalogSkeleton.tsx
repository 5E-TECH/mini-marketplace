import { ProductCardSkeleton, Skeleton } from '@/components/ui/Skeleton';

/**
 * Katalog yuklanayotganda (SiteStates «Yuklanish»): non ushoqlari, sarlavha, chiplar va kartochkalar o'rnida
 * kulrang bloklar — sahifa «qotib qolgan»dek ko'rinmaydi. Desktopda chap ustun (filtrlar) ham.
 * Sahifadagi `Suspense` fallback'i (filtr o'zgarganda emas — u paytda eski ro'yxat xiralashadi).
 */
export function CatalogSkeleton() {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-4 pt-3.5 pb-12 md:px-8 md:pt-5 md:pb-16"
    >
      <Skeleton className="h-3.5 w-1/2 md:w-48" />
      <Skeleton className="mt-3.5 h-[26px] w-2/5 rounded-lg md:h-9 md:w-64" />
      <div aria-hidden="true" className="mt-3.5 flex gap-2 md:hidden">
        <Skeleton tone="surface" className="h-[34px] w-[84px] rounded-full" />
        <Skeleton tone="surface" className="h-[34px] w-[100px] rounded-full" />
        <Skeleton tone="surface" className="h-[34px] w-[76px] rounded-full" />
      </div>
      <div className="mt-3.5 flex gap-8 md:mt-6">
        <div aria-hidden="true" className="hidden w-60 shrink-0 flex-col gap-3 md:flex">
          <Skeleton className="h-4 w-20" />
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} tone="surface" className="h-6 w-full" />
          ))}
          <Skeleton className="mt-4 h-4 w-24" />
          <Skeleton tone="surface" className="h-[42px] w-full rounded-[10px]" />
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] md:gap-x-5 md:gap-y-7">
          {Array.from({ length: 6 }, (_, index) => (
            <ProductCardSkeleton key={index} />
          ))}
        </div>
      </div>
    </main>
  );
}
