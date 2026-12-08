import { SectionPlaceholder } from '@/components/SectionPlaceholder';

/** Vaqtinchalik sahifa — bo'limning o'z kartasida almashtiriladi. */
export default function PagesPage() {
  return (
    <SectionPlaceholder
      section="pages"
      features={[
        'Biz haqimizda, Yetkazib berish, Aloqa va boshqa sahifalar',
        'Kengaytirilgan muharrirda uz/ru matn',
        'Footerʼda koʻrsatish',
      ]}
    />
  );
}
