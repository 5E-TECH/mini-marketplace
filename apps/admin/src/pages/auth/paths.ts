import { LOGIN_PATH } from '@/auth/redirect';

/** Parolni tiklash — /login ostida: `safeNextPath` uni `next` sifatida qabul qilmaydi, RequireAuth dan tashqarida */
export const RESET_PATH = `${LOGIN_PATH}/reset`;

/** Kirish ↔ tiklash orasida uzatiladigan holat (router state — manzil satriga yozilmaydi) */
export interface AuthNavState {
  /** Oldingi sahifada yozilgan login (qayta yozmaslik uchun) */
  login?: string;
  /** Parol endigina yangilandi — kirish sahifasida xabar */
  passwordReset?: boolean;
}

export function readAuthNavState(state: unknown): AuthNavState {
  if (!state || typeof state !== 'object') return {};
  const { login, passwordReset } = state as Record<string, unknown>;
  return {
    login: typeof login === 'string' && login.trim() ? login.trim().slice(0, 50) : undefined,
    passwordReset: passwordReset === true,
  };
}

/** Kirgandan keyin qaytiladigan sahifani (`next`) saqlab o'tish: `/login/reset?next=%2Forders` */
export function withNext(pathname: string, next: string): string {
  return next === '/' ? pathname : `${pathname}?${new URLSearchParams({ next }).toString()}`;
}

/** API loginni shunday solishtiradi (`trim().toLowerCase()`) */
export const normalizeLogin = (login: string) => login.trim().toLowerCase();
