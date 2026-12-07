import { ProductCardSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';

/*
 * Bosh sahifa yuklanayotganda (API sekin) — haqiqiy bloklar bilan bir xil joy va o'lchamdagi kulrang bloklar:
 * ma'lumot kelganda sahifa sakramaydi. Hammasi ekran o'quvchidan yashirin.
 */

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

function HeaderSkeleton({ className, timer }: { className?: string; timer?: boolean }) {
  return (
    <div className={cn('mb-3.5 flex items-start justify-between gap-3 md:mb-[18px]', className)}>
      {/* Taymer qatori sarlavhadan 4 px (desktop 6 px) pastda — `PromoTimer` bilan bir xil */}
      <div className="flex flex-col gap-1 md:gap-1.5">
        <Skeleton className="h-6 w-36 md:h-[34px] md:w-56" />
        {timer && <Skeleton className="h-4 w-44 md:h-5 md:w-56" />}
      </div>
      <Skeleton className="h-5 w-16 md:w-32" />
    </div>
  );
}

/**
 * Banner o'rni: mobil — bitta kartochka, desktop — ikkita. Pastda boshqaruv qatori o'rni (2+ banner bo'lganda):
 * mobil — nuqtalar (10 + 6 px), desktop — ‹ › tugmalari (16 + 44 px).
 */
export function BannerSkeleton() {
  return (
    <div aria-hidden="true" className="-mt-2 px-4 pb-4 md:mt-0 md:grid md:grid-cols-2 md:gap-6 md:px-0 md:pb-[60px]">
      <Skeleton tone="surface" className="h-56 rounded-panel md:h-[420px] md:rounded-3xl" />
      <Skeleton tone="surface" className="hidden md:block md:h-[420px] md:rounded-3xl" />
    </div>
  );
}

/** Kategoriyalar o'rni: mobil — qator, desktop — to'r */
export function CategoriesSkeleton() {
  return (
    <div aria-hidden="true">
      <HeaderSkeleton className="mb-3 px-4 md:px-0" />
      <div className="flex gap-3 overflow-hidden pl-4 md:grid md:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] md:gap-4 md:pl-0">
        {range(5).map((index) => (
          <div
            key={index}
            className="flex w-[72px] shrink-0 flex-col items-center gap-2 md:w-auto md:items-stretch md:gap-2.5"
          >
            <Skeleton tone="surface" className="size-16 rounded-panel md:h-35 md:w-full md:rounded-[18px]" />
            {/* Nom qatori balandligi: mobil 16 px, desktop 24 px */}
            <div className="flex h-4 w-full items-center justify-center md:h-6 md:justify-start">
              <Skeleton className="h-3 w-12 md:h-4 md:w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Mahsulotlar bloki o'rni. `grid` — aksiyalar (mobil 2×2, taymer qatori bilan),
 * `rail` — yangi/xit (mobil suriladigan qator). Desktopda ikkalasi bitta qator.
 */
export function ProductsSkeleton({ variant }: { variant: 'grid' | 'rail' }) {
  const grid = variant === 'grid';
  return (
    <div aria-hidden="true" className={cn(grid && 'px-4 md:px-0')}>
      <HeaderSkeleton className={cn(!grid && 'px-4 md:px-0')} timer={grid} />
      <div
        className={cn(
          'md:grid md:grid-cols-3 md:gap-x-5 md:gap-y-7 lg:grid-cols-4',
          grid ? 'grid grid-cols-2 gap-x-3 gap-y-5' : 'flex gap-3 overflow-hidden pl-4 md:pl-0',
        )}
      >
        {range(4).map((index) => (
          <div key={index} className={cn(!grid && 'w-[156px] shrink-0 md:w-auto', index === 3 && 'md:max-lg:hidden')}>
            <ProductCardSkeleton />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Butun sahifa (bloklar tartibi hali noma'lum): banner, kategoriyalar va bitta mahsulotlar bloki */
export function HomeSkeleton() {
  return (
    <>
      <BannerSkeleton />
      <CategoriesSkeleton />
      <ProductsSkeleton variant="rail" />
    </>
  );
}
