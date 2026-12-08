import { api } from './client';
import type { AdminRole } from './types';

/** Sozlamalar › Adminlar (faqat Administrator): apps/api/src/admins */
export interface AdminAccount {
  id: number;
  login: string;
  fullName: string;
  role: AdminRole;
  /** false — bloklangan: kira olmaydi, sessiyalari yopilgan */
  isActive: boolean;
  /** Parolni tiklash kodi shu chatga keladi */
  telegramChatId: string | null;
  telegramConnected: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface NewAdmin {
  login: string;
  fullName: string;
  role: AdminRole;
  password: string;
  telegramChatId?: string | null;
}

export interface AdminPatch {
  fullName?: string;
  role?: AdminRole;
  isActive?: boolean;
  telegramChatId?: string | null;
}

export const AdminErrorCode = {
  LoginTaken: 'LOGIN_TAKEN',
  /** Oxirgi faol Administratorni o'chirib, bloklab yoki rolini tushirib bo'lmaydi */
  LastAdmin: 'LAST_ADMIN',
  CannotDeleteSelf: 'CANNOT_DELETE_SELF',
} as const;

export function fetchAdmins(signal?: AbortSignal): Promise<AdminAccount[]> {
  return api.get<AdminAccount[]>('/admin/admins', { signal });
}

export function createAdmin(body: NewAdmin): Promise<AdminAccount> {
  return api.post<AdminAccount>('/admin/admins', body);
}

/** `isActive: false` — bloklash (ochiq sessiyalari darhol yopiladi) */
export function updateAdmin(id: number, patch: AdminPatch): Promise<AdminAccount> {
  return api.patch<AdminAccount>(`/admin/admins/${id}`, patch);
}

/** Yangi parol berish (Telegram ulanmagan bo'lsa). Uning sessiyalari yopiladi */
export function setAdminPassword(id: number, password: string): Promise<{ closedSessions: number }> {
  return api.put<{ closedSessions: number }>(`/admin/admins/${id}/password`, { password });
}

/**
 * O'z parolini almashtirish (joriy parol bilan). `PUT /admin/admins/:id/password` o'ziga ishlatilmaydi — u joriy
 * parolni so'ramaydi. Boshqa qurilmalardagi sessiyalar yopiladi, shu qurilma qoladi.
 */
export function changeOwnPassword(currentPassword: string, newPassword: string): Promise<{ closedSessions: number }> {
  return api.post<{ closedSessions: number }>('/admin/auth/change-password', { currentPassword, newPassword });
}

/** O'chirish (jurnal yozuvlari nomi bilan qoladi) */
export function deleteAdmin(id: number): Promise<void> {
  return api.delete(`/admin/admins/${id}`);
}
