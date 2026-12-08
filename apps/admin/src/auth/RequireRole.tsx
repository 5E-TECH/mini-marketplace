import { Alert } from 'antd';
import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import type { AdminRole } from '@/api/types';
import { hasUnsavedChanges } from '@/hooks/leave-guard';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { canAccess } from './roles';
import { useAdmin } from './session';

/**
 * Bo'lim rolga yopiq bo'lsa (masalan Menejer /settings ni qo'lda yozsa) — menyu bilan «Ruxsat yoʻq».
 * Rol ish paytida o'zgarsa (masalan saqlashda API 403 → rol qayta o'qildi), saqlanmagan formasi bor sahifa
 * yopilmaydi: tepada ogohlantirish chiqadi (matnni nusxalab olish uchun), keyingi o'tishda «Ruxsat yoʻq» ochiladi
 * (`RequireAuth` dagi sessiya yo'qolgandagi qoida bilan bir xil).
 */
export function RequireRole({ roles }: { roles: readonly AdminRole[] }) {
  const admin = useAdmin();
  const location = useLocation();
  const allowed = canAccess(admin.role, roles);
  // Oxirgi marta ruxsat bilan ochilgan sahifa
  const [openAt, setOpenAt] = useState<{ key: string; pathname: string } | null>(null);
  if (allowed && openAt?.key !== location.key) setOpenAt({ key: location.key, pathname: location.pathname });

  const keepPage =
    !allowed &&
    openAt !== null &&
    (openAt.key === location.key || openAt.pathname === location.pathname) &&
    hasUnsavedChanges();
  if (!allowed && !keepPage) return <ForbiddenPage />;

  // Tuzilma bir xil qoladi (ogohlantirish + Outlet): ogohlantirish chiqqanda forma qayta yaratilmaydi
  return (
    <>
      {keepPage ? (
        <Alert
          className="adm-session-alert"
          type="warning"
          showIcon
          title="Bu boʻlim siz uchun yopildi"
          description="Rolingiz oʻzgardi, oʻzgarishlarni saqlab boʻlmaydi. Kerakli matnni nusxalab oling — boshqa sahifaga oʻtganda forma yopiladi."
        />
      ) : null}
      <Outlet />
    </>
  );
}
