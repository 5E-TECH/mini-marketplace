import { Link, useSearchParams } from 'react-router';
import { SectionPlaceholder } from '@/components/SectionPlaceholder';
import { productsListPath } from '@/sections/products/list-query';
import { parsePromotionProducts } from './new-promotion-link';

/**
 * Vaqtinchalik: aksiya formasi ADM-08 da. Hozircha mahsulotlar ro'yxatidagi «Chegirma berish» qaysi
 * mahsulotlarni yuborganini ko'rsatadi (kelishuv: `new-promotion-link.ts`).
 */
export default function NewPromotionPage() {
  const [params] = useSearchParams();
  const ids = parsePromotionProducts(params);
  return (
    <SectionPlaceholder
      section="promotions"
      features={[
        'Aksiya turi, chegirma va muddat',
        'Qamrov: tanlangan mahsulotlar, kategoriya yoki hammasi',
        'Nechta mahsulotga tegishi va saytdagi koʻrinishi',
      ]}
    >
      <p className="adm-placeholder__more" data-testid="promotion-products">
        {ids.length
          ? `Tanlangan mahsulotlar (${ids.length} ta): ${ids.map((id) => `#${id}`).join(', ')}`
          : 'Mahsulot tanlanmagan'}
      </p>
      <p className="adm-placeholder__more">
        <Link to={productsListPath()}>Mahsulotlarga qaytish</Link>
      </p>
    </SectionPlaceholder>
  );
}
