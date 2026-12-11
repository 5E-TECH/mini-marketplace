import { api } from './client';

/** Harakatlar jurnali (faqat Administrator, faqat o'qish): apps/api/src/audit */

export type AuditActorType = 'ADMIN' | 'SYSTEM' | 'GUEST';

/** Maydon o'zgarishi; `{ old, new }` bo'lmagan qiymat — shunchaki ma'lumot (sabab, soni…) */
export type AuditChange = { old: unknown; new: unknown } | unknown;

export interface AuditItem {
  id: number;
  createdAt: string;
  actor: { type: AuditActorType; id: number | null; name: string };
  /** `product.update` */
  action: string;
  actionLabel: string;
  /** `product`, `setting`… (null — bo'limsiz) */
  section: string | null;
  sectionLabel: string;
  entity: { id: string | null; label: string | null };
  /** «Narx: 239 000 → 189 000; Rol: Menejer → Administrator» (API `summarizeChanges`, Excel ham shu) */
  summary: string;
  /** Ichma-ich maydonlar nuqta bilan: `address.uz`. Maxfiy maydon — «[yashirilgan]» */
  changes: Record<string, AuditChange> | null;
  ip: string | null;
}

export interface AuditDetail extends AuditItem {
  userAgent: string | null;
}

export interface AuditList {
  items: AuditItem[];
  total: number;
  page: number;
  pageSize: number;
}

/** Filtr (sanalar — Toshkent kuni, YYYY-MM-DD; `to` — shu kun oxirigacha) */
export interface AuditFilter {
  actorId?: number;
  actorType?: AuditActorType;
  section?: string;
  from?: string;
  to?: string;
}

export interface AuditListQuery extends AuditFilter {
  page?: number;
  pageSize?: number;
}

export interface AuditMeta {
  /** Kim: tizim va hamma adminlar (o'chirilganlari ham) */
  actors: { type: AuditActorType; id: number | null; name: string; login: string | null; deleted: boolean }[];
  sections: { value: string; label: string }[];
  actions: { value: string; label: string }[];
}

/** Eksport chegarasi oshdi: `details.total`, `details.limit` */
export const EXPORT_TOO_LARGE = 'EXPORT_TOO_LARGE';

export function fetchAuditLogs(query: AuditListQuery, signal?: AbortSignal): Promise<AuditList> {
  return api.get<AuditList>('/admin/audit-logs', { query: { ...query }, signal });
}

export function fetchAuditMeta(signal?: AbortSignal): Promise<AuditMeta> {
  return api.get<AuditMeta>('/admin/audit-logs/meta', { signal });
}

export function fetchAuditLog(id: number, signal?: AbortSignal): Promise<AuditDetail> {
  return api.get<AuditDetail>(`/admin/audit-logs/${id}`, { signal });
}

/** Excel (.xlsx) — ro'yxatdagi filtrlar bilan, ko'pi bilan 50 000 qator */
export function exportAuditLogs(filter: AuditFilter): Promise<Blob> {
  return api.get<Blob>('/admin/audit-logs/export', { query: { ...filter }, responseType: 'blob' });
}
