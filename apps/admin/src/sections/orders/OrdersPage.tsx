import { SectionPlaceholder } from '@/components/SectionPlaceholder';

/** Vaqtinchalik sahifa — bo'limning o'z kartasida almashtiriladi. */
export default function OrdersPage() {
  return (
    <SectionPlaceholder
      section="orders"
      features={[
        'Roʻyxat va filtr: holat, sana, manba',
        'Holatlar: Yangi → Tasdiqlandi → Yuborildi → Yetkazildi / Bekor qilindi',
        'Mijoz maʼlumoti, izoh va reklama manbasi',
        "Excel'ga eksport",
      ]}
    />
  );
}
