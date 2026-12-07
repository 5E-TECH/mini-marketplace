import { ProductCardSkeleton, Skeleton } from '@/components/ui/Skeleton';

/**
 * Aksiyalar sahifasi yuklanayotganda (SiteStates «Yuklanish»): sarlavha, aksiya kartasi, chiplar va
 * kartochkalar o'rnida kulrang bloklar. Sahifadagi `Suspense` fallback'i.
 */
export function PromotionsSkeleton() {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-4 pt-3.5 pb-12 md:px-8 md:pt-5 md:pb-16"
    >
      <Skeleton className="h-3.5 w-1/2 md:w-48" />
      <Skeleton className="mt-3.5 h-[26px] w-2/5 rounded-lg md:h-9 md:w-64" />
      <div aria-hidden="true" className="mt-4 grid gap-5 md:mt-7 md:grid-cols-2">
        <Skeleton tone="surface" className="h-[236px] w-full rounded-[20px] md:h-[340px] md:rounded-[24px]" />
        <Skeleton tone="surface" className="hidden h-[340px] w-full rounded-[24px] md:block" />
      </div>
      <div aria-hidden="true" className="mt-5 flex gap-2 md:mt-8">
        <Skeleton tone="surface" className="h-9 w-[92px] rounded-full md:h-10" />
        <Skeleton tone="surface" className="h-9 w-[132px] rounded-full md:h-10" />
        <Skeleton tone="surface" className="h-9 w-[112px] rounded-full md:h-10" />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:mt-6 md:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] md:gap-x-5 md:gap-y-7">
        {Array.from({ length: 6 }, (_, index) => (
          <ProductCardSkeleton key={index} />
        ))}
      </div>
    </main>
  );
}
