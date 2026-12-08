import { cn } from '@/lib/cn';

/** Yuklanish bloki: internet sekin bo'lsa sahifa «qotib qolgan»dek ko'rinmaydi. */
export function Skeleton({ className, tone = 'line' }: { className?: string; tone?: 'line' | 'surface' }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-shimmer rounded-md', tone === 'line' ? 'bg-line-soft' : 'bg-surface', className)}
    />
  );
}

/**
 * Mahsulot kartochkasi o'rnidagi skeleton — `ProductCard` bilan bir xil o'lchamda (ma'lumot kelganda sakramaydi):
 * rasm 4:5, nom (mobil 2×20 px, desktop 2×22 px — kartochkadagi `min-h-11` bilan bir xil), narx qatori (mobil 24 px,
 * desktop 28 px; tor kartochkada — < 162 px: mobil qator 156 px, 360 px dagi to'r — 2 qator, 40 px, kartochkadagi
 * `NARROW_CARD_PRICE` bilan bir xil shart).
 */
export function ProductCardSkeleton() {
  return (
    <div aria-hidden="true" className="@container flex flex-col gap-2 md:gap-2.5">
      <Skeleton tone="surface" className="aspect-[4/5] rounded-card md:rounded-[18px]" />
      <div className="flex h-10 flex-col justify-center gap-2 md:h-11">
        <Skeleton className="h-3 w-[85%]" />
        <Skeleton className="h-3 w-[60%]" />
      </div>
      <div className="flex h-6 items-center md:h-7 @max-[162px]:h-10">
        <Skeleton className="h-4 w-[55%]" />
      </div>
    </div>
  );
}
