import { SectionPlaceholder } from '@/components/SectionPlaceholder';

/** Vaqtinchalik sahifa — bo'limning o'z kartasida almashtiriladi. */
export default function SettingsPage() {
  return (
    <SectionPlaceholder
      section="settings"
      features={[
        'Kontaktlar va ijtimoiy tarmoqlar',
        'Yetkazish narxlari',
        'Meta Pixel va Conversions API',
        'Telegram bot va guruh',
        'Adminlar va rollar',
      ]}
    />
  );
}
