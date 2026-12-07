import { ProductCardSkeleton, Skeleton } from '@/components/ui/Skeleton';

/** Natijalar kelguncha (SiteStates «Yuklanish»): sarlavha, tablar va kartochkalar o'rnida kulrang bloklar */
export function SearchSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col px-4 md:px-0">
      <Skeleton className="h-5 w-3/5 md:h-10 md:w-96 md:rounded-lg" />
      <div aria-hidden="true" className="mt-4 flex gap-2 md:mt-6">
        <Skeleton tone="surface" className="h-[34px] w-[84px] rounded-full md:h-[38px]" />
        <Skeleton tone="surface" className="h-[34px] w-[110px] rounded-full md:h-[38px]" />
        <Skeleton tone="surface" className="h-[34px] w-[96px] rounded-full md:h-[38px]" />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:mt-6 md:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] md:gap-x-5 md:gap-y-7">
        {Array.from({ length: 6 }, (_, index) => (
          <ProductCardSkeleton key={index} />
        ))}
      </div>
    </div>
  );
}
