import { z } from 'zod';
import { fromTashkentTime } from '../common/time.js';
import { AUDIT_SECTIONS } from './audit.labels.js';

const isRealDay = (value: string) => {
  try {
    fromTashkentTime(`${value}T00:00`);
    return true;
  } catch {
    return false;
  }
};

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Sana YYYY-MM-DD ko‘rinishida (Toshkent vaqti)')
  .refine(isRealDay, "Bunday sana yo'q");

const filterShape = {
  actorId: z.coerce.number().int().positive().optional(),
  actorType: z.enum(['ADMIN', 'SYSTEM', 'GUEST']).optional(),
  section: z.enum(Object.keys(AUDIT_SECTIONS) as [keyof typeof AUDIT_SECTIONS]).optional(),
  action: z.string().trim().regex(/^[a-z_]+\.[a-z_]+$/, 'Masalan: product.update').max(60).optional(),
  entityId: z.string().trim().min(1).max(40).optional(),
  from: day.optional(),
  to: day.optional(),
  /** Obyekt nomi yoki kim bo'yicha qidiruv */
  q: z.string().trim().min(1).max(100).optional(),
};

const periodValid = (filter: { from?: string; to?: string }) => !filter.from || !filter.to || filter.from <= filter.to;
const periodError = { path: ['to'], message: "«gacha» sanasi «dan» sanasidan oldin bo'lmasligi kerak" };

/** Jurnal filtri (eksport uchun). Sanalar Toshkent kuni bo'yicha, `to` — shu kun oxirigacha. */
export const auditFilterSchema = z.strictObject(filterShape).refine(periodValid, periodError);
export type AuditFilter = z.infer<typeof auditFilterSchema>;

/** Ro'yxat: filtr + sahifalash */
export const auditListSchema = z
  .strictObject({
    ...filterShape,
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine(periodValid, periodError);
export type AuditListQuery = z.infer<typeof auditListSchema>;

export const auditIdSchema = z.coerce.number().int().positive();
