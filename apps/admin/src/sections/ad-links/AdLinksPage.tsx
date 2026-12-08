import { SectionPlaceholder } from '@/components/SectionPlaceholder';

/** Vaqtinchalik sahifa — bo'limning o'z kartasida almashtiriladi. */
export default function AdLinksPage() {
  return (
    <SectionPlaceholder
      section="adLinks"
      features={[
        'Mahsulot va mijoz tushadigan sahifani tanlash',
        'UTM belgilari bilan tayyor havola va QR-kod',
        'Reklamaga tayyorlik tekshiruvi va natijalar',
      ]}
    />
  );
}
