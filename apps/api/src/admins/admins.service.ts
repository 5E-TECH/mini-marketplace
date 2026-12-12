import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthAdmin } from '../auth/auth.types.js';
import { AuthThrottleService } from '../auth/auth-throttle.service.js';
import { SessionService } from '../auth/session.service.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { hashPassword } from '../common/password.js';
import { Prisma } from '../generated/prisma/client.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateAdminBody, UpdateAdminBody } from './admins.schemas.js';

export const AdminErrorCode = {
  LoginTaken: 'LOGIN_TAKEN',
  LastAdmin: 'LAST_ADMIN',
  CannotDeleteSelf: 'CANNOT_DELETE_SELF',
} as const;

const select = {
  id: true,
  login: true,
  fullName: true,
  role: true,
  isActive: true,
  telegramChatId: true,
  lastLoginAt: true,
  createdAt: true,
} satisfies Prisma.AdminUserSelect;

type AdminRow = Prisma.AdminUserGetPayload<{ select: typeof select }>;

const view = (admin: AdminRow) => ({ ...admin, telegramConnected: admin.telegramChatId !== null });

/** Jurnalda kuzatiladigan maydonlar */
const AUDITED_FIELDS = ['login', 'fullName', 'role', 'isActive', 'telegramChatId'] as const;
const labelOf = (admin: { fullName: string; login: string }) => `${admin.fullName} (${admin.login})`;

/** Adminlar bo'limi (faqat Administrator). O'chirish — yumshoq: jurnal yozuvlari nomi bilan qoladi. */
@Injectable()
export class AdminsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly throttle: AuthThrottleService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const admins = await this.prisma.adminUser.findMany({ where: { deletedAt: null }, select, orderBy: { id: 'asc' } });
    return admins.map(view);
  }

  async create(body: CreateAdminBody) {
    try {
      const admin = await this.prisma.adminUser.create({
        data: {
          login: body.login,
          fullName: body.fullName,
          role: body.role,
          telegramChatId: body.telegramChatId ?? null,
          passwordHash: await hashPassword(body.password),
          passwordChangedAt: new Date(),
        },
        select,
      });
      await this.audit.recordChange({
        action: 'admin.create',
        section: 'admin',
        entityId: admin.id,
        entityLabel: labelOf(admin),
        before: {},
        after: admin,
        only: AUDITED_FIELDS,
      });
      return view(admin);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException(HttpStatus.CONFLICT, AdminErrorCode.LoginTaken, 'Bu login band', [
          { field: 'login', message: 'Bu login band — boshqasini tanlang' },
        ]);
      }
      throw error;
    }
  }

  async update(id: number, body: UpdateAdminBody) {
    const { updated: admin, wasActive } = await this.prisma.$transaction(async (tx) => {
      await this.lockActiveAdmins(tx);
      const target = await this.findOrThrow(tx, id);
      const losesAdminRights =
        target.role === AdminRole.ADMIN &&
        target.isActive &&
        ((body.role !== undefined && body.role !== AdminRole.ADMIN) || body.isActive === false);
      if (losesAdminRights) await this.assertAnotherAdmin(tx, target.id);
      const updated = await tx.adminUser.update({ where: { id }, data: body, select });
      // O'zgarishsiz saqlash jurnalga yozilmaydi
      await this.audit.recordChange(
        { action: 'admin.update', section: 'admin', entityId: id, entityLabel: labelOf(updated), before: target, after: updated, only: AUDITED_FIELDS },
        tx,
      );
      return { updated, wasActive: target.isActive };
    });
    // Bloklangan admin darhol chiqadi
    if (body.isActive === false) await this.sessions.revokeAll(id);
    // Blokdan chiqarilgan admin noldan boshlaydi: blok paytidagi xato urinishlar sanalmaydi (yangi parol berilgandagi kabi)
    if (body.isActive === true && !wasActive) await this.throttle.reset(admin.login);
    return view(admin);
  }

  /** Administrator boshqa adminning parolini tiklaydi (Telegram ulanmagan holat). Uning sessiyalari yopiladi. */
  async setPassword(id: number, password: string, current: AuthAdmin) {
    const target = await this.findOrThrow(this.prisma, id);
    await this.prisma.adminUser.update({
      where: { id },
      data: { passwordHash: await hashPassword(password), passwordChangedAt: new Date() },
    });
    const closedSessions = await this.sessions.revokeAll(id, id === current.id ? current.sessionId : undefined);
    await this.throttle.reset(target.login);
    await this.audit.record({
      action: 'admin.password_set',
      section: 'admin',
      entityId: id,
      entityLabel: labelOf(target),
      // Qiymat yozilmaydi — faqat o'zgargani
      changes: { password: 'yangilandi', closedSessions },
    });
    return { closedSessions };
  }

  async remove(id: number, current: AuthAdmin) {
    if (id === current.id) {
      throw new AppException(HttpStatus.CONFLICT, AdminErrorCode.CannotDeleteSelf, "O'zingizni o'chira olmaysiz");
    }
    await this.prisma.$transaction(async (tx) => {
      await this.lockActiveAdmins(tx);
      const target = await this.findOrThrow(tx, id);
      if (target.role === AdminRole.ADMIN && target.isActive) await this.assertAnotherAdmin(tx, target.id);
      await tx.adminUser.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
      await this.audit.record({ action: 'admin.delete', section: 'admin', entityId: id, entityLabel: labelOf(target) }, tx);
    });
    await this.sessions.revokeAll(id);
  }

  private async findOrThrow(client: Prisma.TransactionClient | PrismaService, id: number) {
    const admin = await client.adminUser.findFirst({ where: { id, deletedAt: null } });
    if (!admin) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Admin topilmadi');
    return admin;
  }

  /**
   * Faol Administratorlar qatorlari qulflanadi: ikki admin bir vaqtda bir-birining rolini
   * tushirsa ham kamida bittasi qoladi.
   */
  private lockActiveAdmins(tx: Prisma.TransactionClient) {
    return tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM admin_users WHERE role = 'ADMIN' AND is_active AND deleted_at IS NULL ORDER BY id FOR UPDATE`;
  }

  private async assertAnotherAdmin(tx: Prisma.TransactionClient, exceptId: number) {
    const admins = await this.lockActiveAdmins(tx);
    if (!admins.some((admin) => admin.id !== exceptId)) {
      throw new AppException(
        HttpStatus.CONFLICT,
        AdminErrorCode.LastAdmin,
        "Oxirgi Administratorni o'chirib, bloklab yoki rolini o'zgartirib bo'lmaydi. Avval boshqa Administrator qo'shing",
      );
    }
  }
}
