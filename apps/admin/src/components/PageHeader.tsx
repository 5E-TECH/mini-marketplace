import type { ReactNode } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** O'ng tomondagi tugmalar (telefonda pastga tushadi) */
  actions?: ReactNode;
}

/** Sahifa sarlavhasi (maket: AdminDashboard — h1, izoh, o'ngda amallar). Brauzer tab nomini ham qo'yadi. */
export function PageHeader({ title, description, actions }: PageHeaderProps) {
  useDocumentTitle(title);
  return (
    <div className="adm-page-header">
      <div className="adm-page-header__text">
        <h1 className="adm-page-title">{title}</h1>
        {description ? <p className="adm-page-desc">{description}</p> : null}
      </div>
      {actions ? <div className="adm-page-actions">{actions}</div> : null}
    </div>
  );
}
