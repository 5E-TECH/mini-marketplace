import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchPromotions, type PromotionListItem, type PromotionStatus } from '@/api/promotions';
import { discountBadge, formatPeriod, productsCount } from './format';
import { StatusTag, scopeText, type CategoryCatalog } from './parts';
import { promotionPath } from './paths';

const ORDER: Record<PromotionStatus, number> = { ACTIVE: 0, SCHEDULED: 1, ENDED: 2, DISABLED: 3 };
const LIMIT = 5;

/** Qamrov: «3 ta mahsulot» (tanlanganlar), kategoriya nomi yoki «barcha mahsulotlar» — hamma holatda bir xil */
function scopeNote(item: PromotionListItem, categories: CategoryCatalog): string {
  if (item.scope === 'PRODUCTS') return productsCount(item.productIds.length);
  return scopeText(item, categories).replace(/^Barcha/, 'barcha');
}

/** «Boshqa aksiyalar» (maket: AdminPromo, o'ng ustun): faol, rejalashtirilgan, keyin qolganlari */
export function OtherPromotions({
  excludeId,
  categories,
  now,
}: {
  excludeId?: number;
  categories: CategoryCatalog;
  now: number;
}) {
  const [items, setItems] = useState<PromotionListItem[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchPromotions(controller.signal).then(
      (list) => setItems(list.items),
      () => undefined,
    );
    return () => controller.abort();
  }, []);

  const others = (items ?? [])
    .filter((item) => item.id !== excludeId)
    .sort((a, b) => ORDER[a.status] - ORDER[b.status])
    .slice(0, LIMIT);
  if (!others.length) return null;

  return (
    <section className="adm-promo-section adm-promo-others" aria-labelledby="promo-others-title">
      <h2 id="promo-others-title" className="adm-promo-section__title">
        Boshqa aksiyalar
      </h2>
      <ul className="adm-promo-others__list">
        {others.map((item) => (
          <li key={item.id} className="adm-promo-others__item">
            <div className="adm-promo-others__text">
              <Link to={promotionPath(item.id)} className="adm-promo-others__name">
                {item.nameUz} · {discountBadge(item.type, item.value)}
              </Link>
              <div className="adm-promo-others__meta">
                {formatPeriod(item.startsAtLocal, item.endsAtLocal, now)} · {scopeNote(item, categories)}
              </div>
            </div>
            <StatusTag status={item.status} />
          </li>
        ))}
      </ul>
    </section>
  );
}
