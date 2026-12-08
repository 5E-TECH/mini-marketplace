import { Outlet } from 'react-router';
import type { AdminRole } from '@/api/types';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { canAccess } from './roles';
import { useAdmin } from './session';

/** Bo'lim rolga yopiq bo'lsa (masalan Menejer /settings ni qo'lda yozsa) — menyu bilan «Ruxsat yoʻq». */
export function RequireRole({ roles }: { roles: readonly AdminRole[] }) {
  const admin = useAdmin();
  return canAccess(admin.role, roles) ? <Outlet /> : <ForbiddenPage />;
}
