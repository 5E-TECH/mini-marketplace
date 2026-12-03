import { HttpStatus, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { AppException, ErrorCode } from '../common/errors.js';
import { escapeLike } from '../common/search.js';
import { formatTashkent, fromTashkentTime } from '../common/time.js';
import { inBatches, streamXlsx } from '../common/xlsx.js';
import type { AuditLog, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { actionLabel, AUDIT_ACTIONS, AUDIT_SECTIONS, sectionLabel, summarizeChanges } from './audit.labels.js';
import type { AuditFilter, AuditListQuery } from './audit-log.schemas.js';
import { SYSTEM_ACTOR_NAME } from './audit.service.js';

const DAY_MS = 86_400_000;
/** Bitta Excel faylga ko'pi bilan shuncha qator — ko'p bo'lsa davrni toraytirish so'raladi */
export const EXPORT_LIMIT = 50_000;

function whereOf(filter: AuditFilter): Prisma.AuditLogWhereInput {
  const createdAt: Prisma.DateTimeFilter = {};
  if (filter.from) createdAt.gte = fromTashkentTime(`${filter.from}T00:00`);
  if (filter.to) createdAt.lt = new Date(fromTashkentTime(`${filter.to}T00:00`).getTime() + DAY_MS);

  return {
    ...(filter.actorId ? { actorId: filter.actorId } : {}),
    ...(filter.actorType ? { actorType: filter.actorType } : {}),
    ...(filter.section ? { entityType: filter.section } : {}),
    ...(filter.action ? { action: filter.action } : {}),
    ...(filter.entityId ? { entityId: filter.entityId } : {}),
    ...(filter.from || filter.to ? { createdAt } : {}),
    ...(filter.q
      ? {
          OR: [
            { entityLabel: { contains: escapeLike(filter.q), mode: 'insensitive' } },
            { actorName: { contains: escapeLike(filter.q), mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

function view(log: AuditLog) {
  return {
    id: log.id,
    createdAt: log.createdAt,
    actor: { type: log.actorType, id: log.actorId, name: log.actorName },
    action: log.action,
    actionLabel: actionLabel(log.action),
    section: log.entityType,
    sectionLabel: sectionLabel(log.entityType),
    entity: { id: log.entityId, label: log.entityLabel },
    /** Jadvaldagi «Tafsilot» ustuni uchun tayyor matn */
    summary: summarizeChanges(log.changes),
    changes: log.changes,
    ip: log.ip,
  };
}

/** Jurnalni o'qish (faqat o'qish — o'zgartirish va o'chirish yo'q). */
@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AuditListQuery) {
    const { page, pageSize, ...filter } = query;
    const where = whereOf(filter);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items: items.map(view), total, page, pageSize };
  }

  async get(id: number) {
    const log = await this.prisma.auditLog.findUnique({ where: { id } });
    if (!log) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Jurnal yozuvi topilmadi');
    return { ...view(log), userAgent: log.userAgent };
  }

  /** Filtr ro'yxatlari: kim (o'chirilgan adminlar ham), bo'limlar, harakatlar */
  async meta() {
    const admins = await this.prisma.adminUser.findMany({
      select: { id: true, fullName: true, login: true, deletedAt: true },
      orderBy: { id: 'asc' },
    });
    return {
      actors: [
        { type: 'SYSTEM', id: null, name: SYSTEM_ACTOR_NAME, login: null, deleted: false },
        ...admins.map((admin) => ({ type: 'ADMIN', id: admin.id, name: admin.fullName, login: admin.login, deleted: admin.deletedAt !== null })),
      ],
      sections: Object.entries(AUDIT_SECTIONS).map(([value, label]) => ({ value, label })),
      actions: Object.entries(AUDIT_ACTIONS).map(([value, label]) => ({ value, label })),
    };
  }

  /**
   * Excel (.xlsx), oqim bilan: katta jurnal ham xotirani to'ldirmaydi.
   * Harflar (kirill, oʻ/gʻ) o'z holicha — XLSX ichida UTF-8.
   */
  async export(filter: AuditFilter, res: Response) {
    const where = whereOf(filter);
    const total = await this.prisma.auditLog.count({ where });
    if (total > EXPORT_LIMIT) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'EXPORT_TOO_LARGE',
        `Juda ko'p qator (${total}). Bir faylga ko'pi bilan ${EXPORT_LIMIT} — sana oralig'ini toraytiring`,
        undefined,
        { total, limit: EXPORT_LIMIT },
      );
    }

    const rows = async function* (prisma: PrismaService) {
      const logs = inBatches((cursor, take) =>
        prisma.auditLog.findMany({ where, orderBy: { id: 'desc' }, take, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) }),
      );
      for await (const log of logs) {
        yield {
          time: formatTashkent(log.createdAt),
          actor: log.actorName,
          action: actionLabel(log.action),
          section: sectionLabel(log.entityType),
          entity: [log.entityLabel, log.entityId ? `#${log.entityId}` : null].filter(Boolean).join(' '),
          summary: summarizeChanges(log.changes),
          ip: log.ip ?? '',
        };
      }
    };

    await streamXlsx(res, {
      name: 'jurnal',
      sheetName: 'Harakatlar jurnali',
      total,
      columns: [
        { header: 'Vaqt (Toshkent)', key: 'time', width: 18 },
        { header: 'Kim', key: 'actor', width: 24 },
        { header: 'Harakat', key: 'action', width: 34 },
        { header: "Bo'lim", key: 'section', width: 16 },
        { header: 'Obyekt', key: 'entity', width: 32 },
        { header: 'Tafsilot', key: 'summary', width: 70 },
        { header: 'IP', key: 'ip', width: 16 },
      ],
      rows: rows(this.prisma),
    });
  }
}