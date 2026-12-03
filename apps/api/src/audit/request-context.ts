import { AsyncLocalStorage } from 'node:async_hooks';
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import type { AdminRequest, AuthAdmin } from '../auth/auth.types.js';

/** So'rov kimdan kelgani — jurnal xizmati shu orqali «kim» va IP ni o'zi topadi. */
export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
  admin?: AuthAdmin;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** HTTP so'rov ichida — kontekst; navbat ishchisi va boshqa fon jarayonlarida — `undefined` (ya'ni «Tizim»). */
export const currentRequestContext = () => storage.getStore();

export function runWithRequestContext<T>(context: RequestContext, run: () => T): T {
  return storage.run(context, run);
}

/**
 * Global interceptor: guard'dan keyin ishlaydi, shuning uchun kirgan admin ham ma'lum.
 * Handler va u chaqirgan hamma servislar shu kontekst ichida bajariladi.
 */
@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const store: RequestContext = {
      ip: req.ip ?? null,
      userAgent: req.get('user-agent')?.slice(0, 500) ?? null,
      admin: req.admin,
    };
    return new Observable((subscriber) => storage.run(store, () => next.handle().subscribe(subscriber)));
  }
}
