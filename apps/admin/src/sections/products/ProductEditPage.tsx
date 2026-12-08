import { Link, useParams } from 'react-router';
import { SectionPlaceholder } from '@/components/SectionPlaceholder';
import { productsListPath } from './list-query';

/**
 * Vaqtinchalik: qo'shish/tahrirlash formasi ADM-05 da. Ro'yxatdagi «Tahrirlash» shu manzilga olib keladi,
 * «Ro'yxatga qaytish» esa filtr va sahifani tiklaydi (`productsListPath()`).
 */
export default function ProductEditPage() {
  const { id } = useParams();
  return (
    <SectionPlaceholder
      section="products"
      features={[
        id ? `Mahsulot #${id} ni tahrirlash` : 'Yangi mahsulot qoʻshish',
        'Nom va tavsif (uz/ru), narx, tannarx, artikul, qoldiq, SEO',
        'Rasmlarni sudrab yuklash va tartiblash',
      ]}
    >
      <p className="adm-placeholder__more">
        <Link to={productsListPath()}>Roʻyxatga qaytish</Link>
      </p>
    </SectionPlaceholder>
  );
}
