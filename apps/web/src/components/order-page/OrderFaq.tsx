import { ChevronDownIcon } from '@/components/icons';

/**
 * Savol-javob (admin: Sozlamalar → «Buyurtma sahifasi»): brauzerning o'z `<details>` i — JS siz ham ochiladi va
 * klaviaturada ishlaydi; birinchisi ochiq (maket). Bo'sh bo'lsa — blok yo'q.
 */
export function OrderFaq({
  items,
  title,
  className,
}: {
  items: { question: string; answer: string }[];
  title: string;
  className?: string;
}) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="order-faq" className={className}>
      <h2 id="order-faq" className="mb-1 font-display text-h2 font-extrabold">
        {title}
      </h2>
      {items.map((item, index) => (
        <details key={`${index}-${item.question}`} open={index === 0} className="group border-b border-line-soft">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-[15px] leading-[22px] font-semibold break-words [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">{item.question}</span>
            <ChevronDownIcon
              size={20}
              className="shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <p className="mb-3.5 text-sm leading-[22px] break-words whitespace-pre-line text-ink-2">{item.answer}</p>
        </details>
      ))}
    </section>
  );
}
