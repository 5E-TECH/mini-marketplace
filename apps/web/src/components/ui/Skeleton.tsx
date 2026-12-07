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

/** Mahsulot kartochkasi o'rnidagi skeleton. */
export function ProductCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2">
      <Skeleton tone="surface" className="aspect-[4/5] rounded-card" />
      <Skeleton className="h-3 w-[85%]" />
      <Skeleton className="h-4 w-[55%]" />
    </div>
  );
}
