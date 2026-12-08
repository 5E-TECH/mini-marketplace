import { SectionPlaceholder } from '@/components/SectionPlaceholder';

/** Vaqtinchalik sahifa — bo'limning o'z kartasida almashtiriladi. */
export default function BannersPage() {
  return (
    <SectionPlaceholder
      section="banners"
      features={[
        'Slayder bannerlari: uz/ru, havola, muddat',
        'Desktop va mobil uchun alohida rasm',
        'Bosh sahifa bloklari tartibi',
      ]}
    />
  );
}
