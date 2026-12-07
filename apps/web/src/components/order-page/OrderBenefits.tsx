import { BoxIcon, CheckIcon, ExchangeIcon, TruckIcon } from '@/components/icons';

/** Sozlamalardagi tartib: «Ko'rib, keyin to'laysiz», yetkazish, almashtirish (maket ikonkalari) */
const ICONS = [BoxIcon, TruckIcon, ExchangeIcon];

/**
 * Afzalliklar (admin: Sozlamalar → «Buyurtma sahifasi»): mobilda ustma-ust, desktopda yonma-yon.
 * Bo'sh bo'lsa — blok yo'q.
 */
export function OrderBenefits({
  items,
  label,
  className,
}: {
  items: { title: string; text: string }[];
  label: string;
  className?: string;
}) {
  if (!items.length) return null;
  return (
    <section aria-label={label} className={className}>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3.5 rounded-2xl border border-line p-4 md:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
        {items.map((item, index) => {
          const Icon = ICONS[index] ?? CheckIcon;
          return (
            <li key={`${index}-${item.title}`} className="flex items-start gap-3">
              <Icon size={22} className="mt-px shrink-0 text-brand" />
              <span className="min-w-0 break-words">
                <span className="block text-sm leading-5 font-semibold">{item.title}</span>
                {item.text && <span className="block text-caption leading-[19px] text-muted">{item.text}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
