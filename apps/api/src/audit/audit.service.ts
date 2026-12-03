import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditActorType } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuditSection } from './audit.labels.js';
import { type DiffOptions, diffChanges, redact } from './diff.js';
import { currentRequestContext } from './request-context.js';

export const SYSTEM_ACTOR_NAME = 'Tizim';
export const GUEST_ACTOR_NAME = 'Mehmon';

export interface AuditActor {
  type: AuditActorType;
  id?: number | null;
  name: string;
}

export interface AuditEntry {
  /** `<bo'lim>.<harakat>`, masalan `product.update`, `auth.login_failed` */
  action: string;
  section: AuditSection;
  entityId?: string | number | null;
  /** Obyekt nomi yozilgan paytdagi holatida (keyin o'chirilsa ham ko'rinadi) */
  entityLabel?: string | null;
  /** Erkin ma'lumot; maxfiy kalitlar avtomatik yashiriladi */
  changes?: Record<string, unknown> | null;
  /** Berilmasa: so'rovdagi admin; adminsiz so'rov — «Mehmon»; so'rovdan tashqarida — «Tizim» */
  actor?: AuditActor;
}

type Client = Prisma.TransactionClient | PrismaService;

const cut = (value: string | null | undefined, max: number) => (value ? value.slice(0, max) : null);

/**
 * Harakatlar jurnali. O'zgarishni yozgan servis shu yerni chaqiradi — iloji bo'lsa o'sha tranzaksiya
 * ichida (`client`), shunda o'zgarish va yozuv birga saqlanadi yoki birga bekor bo'ladi.
 * Yozuvni o'zgartirish/o'chirish yo'q — bazada trigger bilan ham taqiqlangan.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, client: Client = this.prisma): Promise<void> {
    const context = currentRequestContext();
    const actor = entry.actor ?? this.actorFromContext();
    await client.auditLog.create({
      data: {
        actorType: actor.type,
        actorId: actor.type === AuditActorType.ADMIN ? (actor.id ?? null) : null,
        actorName: actor.name.slice(0, 100),
        action: entry.action,
        entityType: entry.section,
        entityId: entry.entityId === undefined || entry.entityId === null ? null : String(entry.entityId).slice(0, 40),
        entityLabel: cut(entry.entityLabel, 200),
        changes: entry.changes ? (redact(entry.changes) as Prisma.InputJsonValue) : undefined,
        ip: cut(context?.ip, 45),
        userAgent: cut(context?.userAgent, 500),
      },
    });
  }

  /**
   * Eski va yangi holat farqini yozadi. Hech narsa o'zgarmagan bo'lsa yozmaydi va `false` qaytaradi.
   */
  async recordChange(
    entry: Omit<AuditEntry, 'changes'> & { before: unknown; after: unknown } & DiffOptions,
    client: Client = this.prisma,
  ): Promise<boolean> {
    const { before, after, only, ignore, ...rest } = entry;
    const changes = diffChanges(before, after, { only, ignore });
    if (!changes) return false;
    await this.record({ ...rest, changes }, client);
    return true;
  }

  private actorFromContext(): AuditActor {
    const context = currentRequestContext();
    if (!context) return { type: AuditActorType.SYSTEM, name: SYSTEM_ACTOR_NAME };
    if (context.admin) return { type: AuditActorType.ADMIN, id: context.admin.id, name: context.admin.fullName };
    return { type: AuditActorType.GUEST, name: GUEST_ACTOR_NAME };
  }
}
