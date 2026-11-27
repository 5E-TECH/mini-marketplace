import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const HEADER = 'x-request-id';
const SAFE = /^[A-Za-z0-9._-]{1,100}$/;
const store = new WeakMap<Request, string>();

/**
 * Har bir so'rovga ID beradi (Nginx yoki mijoz yuborgan bo'lsa, o'shani oladi).
 * ID javob sarlavhasida va xato javobida qaytadi — logdan xatoni tez topish uchun.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.headers[HEADER];
  const id = typeof incoming === 'string' && SAFE.test(incoming) ? incoming : randomUUID();
  store.set(req, id);
  res.setHeader(HEADER, id);
  next();
}

export function requestIdOf(req: Request): string {
  return store.get(req) ?? '-';
}
