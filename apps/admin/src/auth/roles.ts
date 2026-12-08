import type { AdminRole } from '@/api/types';

export const ALL_ROLES: readonly AdminRole[] = ['ADMIN', 'MANAGER'];
export const ADMIN_ONLY: readonly AdminRole[] = ['ADMIN'];

export const ROLE_LABEL: Record<AdminRole, string> = {
  ADMIN: 'Administrator',
  MANAGER: 'Menejer',
};

/** Yon menyudagi ism ostidagi izoh (maket: «Toʻliq huquq») */
export const ROLE_HINT: Record<AdminRole, string> = {
  ADMIN: 'Toʻliq huquq',
  MANAGER: 'Cheklangan huquq',
};

export function canAccess(role: AdminRole, roles: readonly AdminRole[]): boolean {
  return roles.includes(role);
}
