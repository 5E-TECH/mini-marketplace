import { ProductCardSkeleton, Skeleton } from '@/components/ui/Skeleton';

/**
 * Natijalar kelguncha (SiteStates «Yuklanish»): sarlavha, tablar va kartochkalar o'rnida kulrang bloklar. Qatorlar
 * haqiqiy sahifa bilan bir xil balandlikda — natija kelganda ro'yxat sakramaydi.
 */
export function SearchSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col px-4 md:px-0">
      {/* Mobil: sarlavha qatori 54 px (haqiqiysi ham `min-h-[54px]`: 1 yoki 2 qatorli sarlavha) va saralash (44 px);
          desktop: 42 px sarlavha */}
      <div className="flex items-start justify-between gap-3 md:mt-1.5">
        <div aria-hidden="true" className="flex h-[54px] min-w-0 flex-1 flex-col pt-2.5 md:hidden">
          <div className="flex h-[22px] items-center">
            <Skeleton className="h-3.5 w-full" />
          </div>
          <div className="flex h-[22px] items-center">
            <Skeleton className="h-3.5 w-2/5" />
          </div>
        </div>
        <Skeleton tone="surface" className="h-11 w-28 shrink-0 rounded-field md:hidden" />
        <Skeleton className="hidden h-[42px] w-96 rounded-lg md:block" />
      </div>
      {/* Tablar: mobilda 34 px, desktopda saralash bilan bitta 40 px qator */}
      <div aria-hidden="true" className="mt-3 flex gap-2 md:mt-6 md:h-10 md:items-center">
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
