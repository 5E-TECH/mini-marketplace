import { SectionPlaceholder } from '@/components/SectionPlaceholder';

/** Vaqtinchalik sahifa — bo'limning o'z kartasida almashtiriladi. */
export default function PromotionsPage() {
  return (
    <SectionPlaceholder
      section="promotions"
      features={[
        'Aksiya yaratish: mahsulot yoki kategoriya, muddat',
        'Holatlar: rejalashtirilgan, faol, tugagan, oʻchirilgan',
        'Saytda oldindan koʻrish',
      ]}
    />
  );
}
