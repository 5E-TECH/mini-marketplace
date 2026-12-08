import { SectionPlaceholder } from '@/components/SectionPlaceholder';

/** Vaqtinchalik sahifa — bo'limning o'z kartasida almashtiriladi. */
export default function ProductsPage() {
  return (
    <SectionPlaceholder
      section="products"
      features={[
        'Roʻyxat, qidiruv va filtr',
        'Qoʻshish va tahrirlash: uz/ru, narx, tannarx, artikul, qoldiq, SEO',
        'Rasmlarni sudrab yuklash va tartiblash',
        'Qoralama, nashr, yashirish, nusxa olish va ommaviy amallar',
        'Excelʼga eksport',
      ]}
    />
  );
}
