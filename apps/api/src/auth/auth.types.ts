import type { Request } from 'express';
import type { AdminRole } from '../generated/prisma/enums.js';

/** Kirgan admin — guard so'rovga biriktiradi. */
export interface AuthAdmin {
  id: number;
  login: string;
  fullName: string;
  role: AdminRole;
  sessionId: string;
}

export type AdminRequest = Request & { admin?: AuthAdmin };

/** So'rov kimdan kelgani (sessiya va jurnal uchun) */
export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
}

export function clientInfo(req: Request): ClientInfo {
  return {
    ip: req.ip ?? null,
    userAgent: req.get('user-agent')?.slice(0, 500) ?? null,
  };
}
