import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import type { AdminRequest, AuthAdmin } from '../auth/auth.types.js';
import { AdminRole } from '../generated/prisma/enums.js';

/**
 * Tannarx — faqat Administratorga (TZ 5-bo'lim: «tannarx faqat adminda ko'rinadi»; ADM-05 formasi ham Menejerga
 * ko'rsatmaydi). Qoida formada emas, shu yerda — API'da: Menejer javobida `costPrice` hech qayerda bo'lmaydi
 * (ro'yxat, to'liq mahsulot, avtosaqlangan qoralama, aksiya tahlili), Excel'da «Tannarx» ustuni yo'q,
 * yuborgan `costPrice` esa e'tiborga olinmaydi. «Narx tannarxdan past» ogohlantirishi qoladi — unda summa yo'q.
 */
export const canSeeCost = (admin: Pick<AuthAdmin, 'role'> | undefined): boolean => admin?.role === AdminRole.ADMIN;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));

/** Javob nusxasi, hamma darajadagi `costPrice` kalitlarisiz (Date va boshqa obyektlar o'zgarmaydi) */
export function withoutCost<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item: unknown) => withoutCost(item)) as T;
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, nested]) => (key === 'costPrice' ? [] : [[key, withoutCost(nested)]]))) as T;
}

/** Tannarxi bor javoblar (mahsulotlar, aksiyalar): Menejerga — tannarxsiz */
@Injectable()
export class HideCostFromManager implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const admin = context.switchToHttp().getRequest<AdminRequest>().admin;
    return canSeeCost(admin) ? next.handle() : next.handle().pipe(map((body: unknown) => withoutCost(body)));
  }
}
