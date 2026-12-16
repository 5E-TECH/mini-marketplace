import { ArgumentsHost, BadRequestException, HttpStatus, Logger, NotFoundException } from '@nestjs/common';
import { vi } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { AppException, ValidationException } from './errors.js';
import { HttpExceptionFilter } from './http-exception.filter.js';
import { NUL_TEXT_MESSAGE } from './nul-byte.js';

function run(exception: unknown) {
  const json = vi.fn((_body: Record<string, unknown>) => undefined);
  const status = vi.fn((_code: number) => ({ json }));
  const req = { method: 'GET', originalUrl: '/x', url: '/x', headers: {} };
  const setHeader = vi.fn((_name: string, _value: string) => undefined);
  const res = { status, setHeader, headersSent: false };
  const host = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  return {
    status: status.mock.calls[0]?.[0],
    body: json.mock.calls[0]?.[0] as Record<string, any>,
    headers: Object.fromEntries(setHeader.mock.calls),
  };
}

describe('HttpExceptionFilter', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maydon xatolarini kod va maydon nomi bilan qaytaradi', () => {
    const { status, body } = run(new ValidationException([{ field: 'failTimes', message: 'Too big' }]));
    expect(status).toBe(400);
    expect(body).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      fields: [{ field: 'failTimes', message: 'Too big' }],
      path: '/x',
    });
    expect(body.requestId).toBeTypeOf('string');
    expect(body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("AppException o'z kodini va xabarini saqlaydi", () => {
    const { body } = run(new AppException(HttpStatus.CONFLICT, 'SLUG_TAKEN', 'Bu havola band'));
    expect(body).toMatchObject({ statusCode: 409, code: 'SLUG_TAKEN', message: 'Bu havola band' });
    expect(body).not.toHaveProperty('fields');
  });

  it('details qaytadi, retryAfterSeconds bo‘lsa Retry-After sarlavhasi qo‘yiladi', () => {
    const { status, body, headers } = run(
      new AppException(HttpStatus.TOO_MANY_REQUESTS, 'LOGIN_LOCKED', 'Bloklangan', undefined, { retryAfterSeconds: 899.2 }),
    );
    expect(status).toBe(429);
    expect(body.details).toEqual({ retryAfterSeconds: 899.2 });
    expect(headers).toEqual({ 'Retry-After': '900' });
  });

  it("Nest'ning inglizcha 404 matni o'rniga o'zbekcha standart xabar (TC4)", () => {
    const { status, body } = run(new NotFoundException('Cannot GET /nope'));
    expect(status).toBe(404);
    expect(body).toMatchObject({ code: 'NOT_FOUND', message: 'Topilmadi' });
    expect(JSON.stringify(body)).not.toContain('Cannot GET');
  });

  it("Nest o'ragan noto'g'ri JSON — 400 va tushunarli xabar", () => {
    const cause = Object.assign(new SyntaxError('Unexpected token'), { status: 400, type: 'entity.parse.failed' });
    const { status, body } = run(new BadRequestException('Unexpected token', { cause }));
    expect(status).toBe(400);
    expect(body).toMatchObject({ code: 'BAD_REQUEST', message: 'Soʻrov tanasi toʻgʻri JSON emas' });
  });

  it("noto'g'ri JSON — 400", () => {
    const error = Object.assign(new SyntaxError('Unexpected token'), { status: 400, type: 'entity.parse.failed' });
    const { status, body } = run(error);
    expect(status).toBe(400);
    expect(body).toMatchObject({ code: 'BAD_REQUEST', message: 'Soʻrov tanasi toʻgʻri JSON emas' });
  });

  it('kutilmagan xatoda stack trace mijozga chiqmaydi, lekin logga yoziladi', () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { status, body } = run(new TypeError('secret internal detail'));
    expect(status).toBe(500);
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toContain('secret internal detail');
    expect(JSON.stringify(body)).not.toContain('at ');
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0]?.[0]).toContain('secret internal detail');
  });

  it('bazadagi qoida rad etsa — 500 emas: CHECK → 400, unikal → 409, yo‘q → 404', () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const check = new Prisma.PrismaClientKnownRequestError(
      'Database error. Code: `23514`. Message: `new row for relation "products" violates check constraint "products_sale_price_valid"`',
      { code: 'P2039', clientVersion: '7', meta: { driverAdapterError: { cause: { originalCode: '23514' } } } },
    );
    expect(run(check)).toMatchObject({ status: 400, body: { code: 'CONSTRAINT_VIOLATION', details: { constraint: 'products_sale_price_valid' } } });
    expect(run(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '7' })).status).toBe(409);
    expect(run(new Prisma.PrismaClientKnownRequestError('none', { code: 'P2025', clientVersion: '7' })).status).toBe(404);
    expect(run(new Prisma.PrismaClientKnownRequestError('other', { code: 'P1001', clientVersion: '7' })).status).toBe(500);
  });

  it('matndagi NUL bazaga yetib qolsa (22021 matn, 22P05 JSONB) — 500 emas, 400 va ERROR log yo‘q', () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    for (const code of ['22021', '22P05']) {
      const rejected = new Prisma.PrismaClientKnownRequestError(`Database error. Code: \`${code}\``, {
        code: 'P2039',
        clientVersion: '7',
        meta: { driverAdapterError: { cause: { originalCode: code } } },
      });
      expect(run(rejected)).toMatchObject({ status: 400, body: { code: 'VALIDATION_ERROR', message: NUL_TEXT_MESSAGE } });
    }
    expect(error).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
