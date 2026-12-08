import { Link } from 'react-router';
import { SECTIONS } from '@/app/sections';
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
    >
      {/* Desktop menyusida jurnal alohida band emas (maket: AdminSidebar) — sozlamalar ichidan ochiladi */}
      <p className="adm-placeholder__more">
        <Link to={SECTIONS.auditLog.path}>{SECTIONS.auditLog.title}</Link> — kim, qachon, nimani oʻzgartirgani
      </p>
    </SectionPlaceholder>
  );
}
