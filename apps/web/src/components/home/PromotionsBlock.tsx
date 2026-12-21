import { ProductCard } from '@/components/ui/ProductCard';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import { getProducts, getPromotions } from '@/lib/api/catalog';
import type { ProductCardData, PromotionCard } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { isSaleActive, nextExpiry } from '@/lib/sale';
import { PromoTimer } from './PromoTimer';
import { RefreshOnExpiry } from './RefreshOnExpiry';
import { SectionHeader } from './SectionHeader';
import { resolveEager, type EagerFlag } from './eager';

/** Mahsulotlari olinadigan aksiyalar soni (eng tez tugaydiganlari) va blokdagi kartochkalar soni */
const PROMOTION_LIMIT = 3;
const PRODUCT_LIMIT = 4;
/** Mobil 2 ustun, desktop 3–4 ustun (≤ 290 px) */
const SIZES = '(min-width: 1200px) 290px, (min-width: 900px) 33vw, 50vw';
/** Mobil birinchi qator (2 ta). Ko'prog'i birinchi chizishni kechiktiradi (tarmoq bo'linadi) */
const EAGER_CARDS = 2;

interface PromotionsData {
  promotions: PromotionCard[];
  items: ProductCardData[];
  now: number;
}

/**
 * Bosh sahifada ko'rsatiladigan faol aksiyalar (`showOnHome`, muddati o'tmagan — API tugagan aksiyani ~30 soniya
 * «faol» deb qaytaradi) va ularning eng katta chegirmali mahsulotlari.
 */
async function loadPromotions(locale: Locale): Promise<PromotionsData | null> {
  const { active } = await getPromotions(locale);
  const now = Date.now();
  const promotions = active
    .filter((promotion) => promotion.showOnHome && Date.parse(promotion.endsAt) > now)
    .sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt))
    .slice(0, PROMOTION_LIMIT);
  if (!promotions.length) return null;

  const lists = await Promise.all(
    promotions.map((promotion) =>
      getProducts(locale, { promotion: promotion.id, sort: 'discount', pageSize: PRODUCT_LIMIT }),
    ),
  );
  return { promotions, items: lists.flatMap((list) => list.items), now: Date.now() };
}

/** Takrorlanmaydigan, chegirmasi amaldagi mahsulotlar — eng katta foizlisi birinchi */
function pickProducts(items: ProductCardData[], now: number): ProductCardData[] {
  const seen = new Set<number>();
  const unique: ProductCardData[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (isSaleActive(item, now)) unique.push(item);
  }
  return unique.sort((a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0)).slice(0, PRODUCT_LIMIT);
}

/**
 * «Aksiyalar» bloki: bitta taymer (eng tez tugaydigan, taymeri yoqilgan aksiya) va 4 ta kartochka
 * (mobil 2×2, desktop bitta qator). Faol aksiya yoki mahsulot yo'q bo'lsa — blok chiqmaydi.
 * Muddat tugagach blok serverdan yangilanadi (`RefreshOnExpiry`): tugagan aksiya yo'qoladi, narx oddiy bo'ladi.
 * `eager` — sahifadagi birinchi mahsulotlar bloki: birinchi qator rasmlari mobilda LCP, darhol yuklanadi (funksiya —
 * yuqoridagi bloklar bo'sh-bo'shmasligi aniqlangach, `eagerChain`; so'rov baribir darhol ketadi).
 */
export async function PromotionsBlock({ locale, title, eager }: { locale: Locale; title: string; eager?: EagerFlag }) {
  const data = await loadPromotions(locale).catch((error: unknown) => {
    console.error('[home] PROMOTIONS:', error);
    return null;
  });
  if (!data) return null;
  const { promotions, items, now } = data;
  const products = pickProducts(items, now);
  if (!products.length) return null;
  const first = await resolveEager(eager);

  const t = getT(locale);
  const timer = promotions.find((promotion) => promotion.showTimer);
  const refreshAt = nextExpiry([...promotions.map((p) => p.endsAt), ...items.map((p) => p.saleEndsAt)], now);

  return (
    <section aria-labelledby="home-promotions" className="px-4 md:px-0">
      <SectionHeader
        id="home-promotions"
        title={title}
        href={localePath(locale, '/promotions')}
        mobileLabel={t('home.allPromotionsShort')}
        desktopLabel={t('home.allPromotions')}
      >
        {timer && <PromoTimer endsAt={timer.endsAt} serverNow={now} />}
      </SectionHeader>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 md:gap-x-5 md:gap-y-7 lg:grid-cols-4">
        {products.map((product, index) => (
          // Desktopda bitta qator: md — 3 ta, lg — 4 ta
          <li key={product.id} className={cn('min-w-0', index === 3 && 'md:max-lg:hidden')}>
            <ProductCard product={product} locale={locale} sizes={SIZES} priority={first && index < EAGER_CARDS} />
          </li>
        ))}
      </ul>
      <RefreshOnExpiry at={refreshAt} renderedAt={now} />
    </section>
  );
}
