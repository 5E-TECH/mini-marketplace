import type { ReactNode } from 'react';
import { SECTIONS, type SectionKey } from '@/app/sections';
import { PageHeader } from './PageHeader';

interface SectionPlaceholderProps {
  section: SectionKey;
  /** Bo'limda nimalar bo'lishi (TZ 6-bo'lim) */
  features: readonly string[];
  /** Ro'yxat ostida (masalan bo'lim ichidagi sahifaga havola) */
  children?: ReactNode;
}

/** Hali qurilmagan bo'lim: sarlavha va bo'limda nima bo'lishi. */
export function SectionPlaceholder({ section, features, children }: SectionPlaceholderProps) {
  const { title, icon: Icon } = SECTIONS[section];
  return (
    <>
      <PageHeader title={title} />
      <section className="adm-card adm-placeholder" aria-labelledby={`placeholder-${section}`}>
        <span className="adm-placeholder__icon">
          <Icon size={24} />
        </span>
        <div className="adm-placeholder__body">
          <h2 id={`placeholder-${section}`} className="adm-card-title">
            Bu boʻlim tayyorlanmoqda
          </h2>
          <p className="adm-muted">Tez orada shu yerda:</p>
          <ul className="adm-placeholder__list">
            {features.map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
          {children}
        </div>
      </section>
    </>
  );
}
