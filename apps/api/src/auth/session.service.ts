import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { SESSION_TOUCH_INTERVAL_MS, SESSION_TTL } from './auth.constants.js';
import type { AuthAdmin, ClientInfo } from './auth.types.js';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export interface CreatedSession {
  token: string;
  sessionId: string;
  remember: boolean;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

/**
 * Admin sessiyalari bazada: chiqish, «barcha qurilmalardan chiqish», parol o'zgarishi va
 * adminni bloklash darhol kuchga kiradi. Token faqat cookie'da, bazada — uning SHA-256 hash'i.
 */
@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  async create(adminId: number, remember: boolean, client: ClientInfo, now = new Date()): Promise<CreatedSession> {
    const token = randomBytes(32).toString('base64url');
    const ttl = remember ? SESSION_TTL.remember : SESSION_TTL.default;
    const expiresAt = new Date(now.getTime() + ttl.idleMs);
    const absoluteExpiresAt = new Date(now.getTime() + ttl.absoluteMs);

    const [session] = await this.prisma.$transaction([
      this.prisma.adminSession.create({
        data: {
          adminId,
          tokenHash: hashToken(token),
          remember,
          ip: client.ip,
          userAgent: client.userAgent,
          createdAt: now,
          lastUsedAt: now,
          expiresAt,
          absoluteExpiresAt,
        },
      }),
      // Shu adminning muddati o'tgan sessiyalari tozalanadi
      this.prisma.adminSession.deleteMany({ where: { adminId, expiresAt: { lt: now } } }),
    ]);
    return { token, sessionId: session.id, remember, expiresAt, absoluteExpiresAt };
  }

  /** Token yaroqli bo'lsa — admin, aks holda null (muddati o'tgan sessiya o'chiriladi). */
  async validate(token: string, now = new Date()): Promise<AuthAdmin | null> {
    const session = await this.prisma.adminSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { admin: { select: { id: true, login: true, fullName: true, role: true, isActive: true, deletedAt: true } } },
    });
    if (!session) return null;

    const expired = session.expiresAt <= now || session.absoluteExpiresAt <= now;
    if (expired || !session.admin.isActive || session.admin.deletedAt) {
      await this.prisma.adminSession.deleteMany({ where: { id: session.id } });
      return null;
    }

    if (now.getTime() - session.lastUsedAt.getTime() >= SESSION_TOUCH_INTERVAL_MS) {
      const ttl = session.remember ? SESSION_TTL.remember : SESSION_TTL.default;
      const idleUntil = Math.min(now.getTime() + ttl.idleMs, session.absoluteExpiresAt.getTime());
      await this.prisma.adminSession.updateMany({
        where: { id: session.id },
        data: { lastUsedAt: now, expiresAt: new Date(idleUntil) },
      });
    }

    const { admin } = session;
    return { id: admin.id, login: admin.login, fullName: admin.fullName, role: admin.role, sessionId: session.id };
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.adminSession.deleteMany({ where: { id: sessionId } });
  }

  /** Adminning hamma sessiyalari (`exceptSessionId` — joriy qurilma qoladi). */
  async revokeAll(adminId: number, exceptSessionId?: string): Promise<number> {
    const { count } = await this.prisma.adminSession.deleteMany({
      where: { adminId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    });
    return count;
  }

  async find(sessionId: string) {
    return this.prisma.adminSession.findUnique({
      where: { id: sessionId },
      select: { id: true, remember: true, createdAt: true, expiresAt: true, absoluteExpiresAt: true },
    });
  }
}
