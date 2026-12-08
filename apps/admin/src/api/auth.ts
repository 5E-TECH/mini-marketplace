import { api } from './client';
import type { Admin, AdminSession } from './types';

export interface LoginInput {
  login: string;
  password: string;
  /** «Eslab qolish»: brauzer yopilib ochilsa ham kirgan holat */
  remember: boolean;
}

export interface AuthResponse {
  admin: Admin;
  session: AdminSession | null;
}

/** /admin/auth — kirish, joriy admin, chiqish (apps/api/src/auth/auth.controller.ts) */
export const authApi = {
  login: (input: LoginInput) => api.post<AuthResponse>('/admin/auth/login', input, { ignoreUnauthorized: true }),
  /** `ignoreUnauthorized` — 401 ni chaqiruvchi o'zi hal qiladi (ilova ochilganda «kirmagan» degani) */
  me: (options: { signal?: AbortSignal; ignoreUnauthorized?: boolean } = {}) =>
    api.get<AuthResponse>('/admin/auth/me', options),
  logout: () => api.post<void>('/admin/auth/logout', undefined, { ignoreUnauthorized: true }),
};
