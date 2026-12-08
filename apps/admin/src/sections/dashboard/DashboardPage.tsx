import { SectionPlaceholder } from '@/components/SectionPlaceholder';

/** Vaqtinchalik sahifa — bo'limning o'z kartasida almashtiriladi. */
export default function DashboardPage() {
  return (
    <SectionPlaceholder
      section="dashboard"
      features={[
        'Bugungi va haftalik buyurtmalar, tushum',
        'Eng koʻp koʻrilgan mahsulotlar',
        'Reklama manbasi (UTM) boʻyicha buyurtmalar',
      ]}
    />
  );
}
