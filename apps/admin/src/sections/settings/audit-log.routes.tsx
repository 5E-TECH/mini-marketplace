import type { RouteObject } from 'react-router';

/** Harakatlar jurnali (/settings/log) — sozlamalar bo'limining bir qismi, faqat Administrator */
export const auditLogRoutes: RouteObject[] = [
  { index: true, lazy: async () => ({ Component: (await import('./AuditLogPage')).default }) },
];
