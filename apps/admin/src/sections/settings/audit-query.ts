import type { AuditFilter, AuditListQuery } from '@/api/audit-log';

/**
 * Jurnal filtri manzilda (`/settings/log?who=admin:2&section=setting&from=2026-12-01&to=2026-12-08&page=2`):
 * sahifa yangilansa yoki «Orqaga» bosilsa filtr saqlanadi, havolani boshqa adminga yuborish mumkin.
 */
export interface LogFilter {
  /** `all` | `admin:<id>` | `system` | `guest` */
  who: string;
  section: string;
  from: string;
  to: string;
  page: number;
}

export const PAGE_SIZE = 50;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WHO = /^(all|system|guest|admin:\d{1,9})$/;
const SECTION = /^[a-zA-Z]{1,30}$/;

export function parseLogFilter(params: URLSearchParams): LogFilter {
  const who = params.get('who') ?? 'all';
  const section = params.get('section') ?? '';
  let from = params.get('from') ?? '';
  let to = params.get('to') ?? '';
  if (!DAY.test(from)) from = '';
  if (!DAY.test(to)) to = '';
  // Teskari oraliq — almashtiriladi (API 400 beradi)
  if (from && to && from > to) [from, to] = [to, from];
  const page = Number(params.get('page'));
  return {
    who: WHO.test(who) ? who : 'all',
    section: SECTION.test(section) ? section : '',
    from,
    to,
    page: Number.isInteger(page) && page > 1 && page < 100_000 ? page : 1,
  };
}

export function logSearchParams(filter: LogFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (filter.who !== 'all') params.set('who', filter.who);
  if (filter.section) params.set('section', filter.section);
  if (filter.from) params.set('from', filter.from);
  if (filter.to) params.set('to', filter.to);
  if (filter.page > 1) params.set('page', String(filter.page));
  return params;
}

/** API filtri (eksport ham shu bilan) */
export function apiFilter(filter: LogFilter): AuditFilter {
  const result: AuditFilter = {};
  if (filter.who.startsWith('admin:')) result.actorId = Number(filter.who.slice('admin:'.length));
  else if (filter.who === 'system') result.actorType = 'SYSTEM';
  else if (filter.who === 'guest') result.actorType = 'GUEST';
  if (filter.section) result.section = filter.section;
  if (filter.from) result.from = filter.from;
  if (filter.to) result.to = filter.to;
  return result;
}

export function apiQuery(filter: LogFilter): AuditListQuery {
  return { ...apiFilter(filter), page: filter.page, pageSize: PAGE_SIZE };
}
