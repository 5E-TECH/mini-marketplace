import { SectionPlaceholder } from '@/components/SectionPlaceholder';

/** Vaqtinchalik sahifa — ADM-13 da almashtiriladi. */
export default function AuditLogPage() {
  return (
    <SectionPlaceholder
      section="auditLog"
      features={[
        'Kim, qachon va nimani oʻzgartirdi',
        'Admin, boʻlim va sana boʻyicha filtr',
        'Eski va yangi qiymat, eksport',
      ]}
    />
  );
}
