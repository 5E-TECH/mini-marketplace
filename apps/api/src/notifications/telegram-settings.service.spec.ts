import { vi } from 'vitest';
import type { AuditService } from '../audit/audit.service.js';
import { telegramError } from '../telegram/telegram.errors.js';
import type { TelegramService, TelegramSettings, TelegramStatus } from '../telegram/telegram.service.js';
import type { LowStockService } from './low-stock.service.js';
import { TelegramSettingsService } from './telegram-settings.service.js';
import type { UndeliveredMessagesService, UndeliveredSummary } from './undelivered.service.js';

const MINUTE = 60_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const SETTINGS: TelegramSettings = {
  chatId: '-1001111111111',
  chatTitle: 'Buyurtmalar',
  botUsername: 'tarvuz_market_bot',
  notifyNewOrder: true,
  notifyLowStock: true,
  tokenSource: 'settings',
  tokenHint: '…abcd',
  tokenUnreadable: false,
};

/** Telegram xatosi holatda qanday yoziladi (TelegramService.recordFailure) */
function failing(status: number, body: Parameters<typeof telegramError>[1], failingFor: number): TelegramStatus {
  const error = telegramError(status, body);
  return {
    state: 'FAILING',
    errorKind: error.kind,
    errorMessage: error.message,
    failingSince: ago(failingFor),
    lastSuccessAt: null,
    lastFailureAt: ago(10_000),
    retryAfterSeconds: error.retryAfterSeconds ?? null,
  };
}
const RATE_LIMITED = (failingFor: number) => failing(429, { description: 'Too Many Requests: retry after 3', parameters: { retry_after: 3 } }, failingFor);
const BOT_REMOVED = failing(403, { description: 'Forbidden: bot was kicked from the supergroup chat' }, 2 * MINUTE);

function setup(options: { settings?: Partial<TelegramSettings>; status: TelegramStatus; undelivered?: UndeliveredSummary; automatic?: boolean }) {
  const telegram = {
    settings: () => Promise.resolve({ ...SETTINGS, ...options.settings }),
    status: () => Promise.resolve(options.status),
  } as unknown as TelegramService;
  const undelivered = {
    summary: vi.fn(() => Promise.resolve(options.undelivered ?? { total: 1, orders: 1 })),
    automatic: options.automatic ?? true,
  } as unknown as UndeliveredMessagesService;
  return new TelegramSettingsService(telegram, {} as LowStockService, {} as AuditService, undelivered);
}

describe('Telegram ogohlantirishi tizim hozir nima qilayotganini aytadi (m4-rv-01)', () => {
  it('429 besh daqiqadan oshdi — «3 soniyadan keyin qayta yuboriladi» emas: yetmagan xabarlar soni va Telegram qaytgach o‘zi yuborilishi', async () => {
    const [alert] = await setup({ status: RATE_LIMITED(6 * MINUTE) }).alerts();
    expect(alert).toMatchObject({ code: 'TELEGRAM_RATE_LIMITED', level: 'error', title: 'Telegram xabarlari yuborilmayapti', selfHealing: true });
    expect(alert!.message).toBe(
      'Telegram guruhga yuborishni vaqtincha cheklayapti (juda koʻp soʻrov). Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach oʻzi yuboriladi',
    );
    expect(alert!.message).not.toMatch(/soniya/);
  });

  it('qisqa uzilish (5 daqiqagacha) — ogohlantirish yo‘q, Buyurtmalar sahifasi uchun hali «boryapti»', async () => {
    const service = setup({ status: RATE_LIMITED(2 * MINUTE) });
    expect(await service.alerts()).toEqual([]);
    expect(await service.newOrdersDelivery()).toBe('ON');
  });

  it('bot guruhdan chiqarilgan (403) — darhol; tuzatish kerak (selfHealing yo‘q), tuzatilgach yetmaganlari o‘zi yuboriladi', async () => {
    const [alert] = await setup({ status: BOT_REMOVED, undelivered: { total: 2, orders: 1 } }).alerts();
    expect(alert).toMatchObject({ code: 'TELEGRAM_BOT_REMOVED', since: BOT_REMOVED.failingSince });
    expect(alert).not.toHaveProperty('selfHealing');
    // Sabab — Telegram xatosining o'z matni (qanday tuzatish kerakligi bilan)
    expect(alert!.message).toBe(`${BOT_REMOVED.errorMessage}. Buyurtmalar saqlanmoqda, guruhga yetmagan 2 ta xabar tuzatilgach oʻzi yuboriladi`);
  });

  it('token bekor qilingan (401), yetmagan xabar yo‘q — keyingilari ham bormasligi aytiladi, qayta yuborish va’da qilinmaydi', async () => {
    const status = failing(401, { description: 'Unauthorized' }, MINUTE);
    const [alert] = await setup({ status, undelivered: { total: 0, orders: 0 } }).alerts();
    expect(alert!.message).toBe(`${status.errorMessage}. Buyurtmalar saqlanmoqda, lekin tuzatilmaguncha yangilarining xabari guruhga bormaydi`);
    expect(alert!.message).toContain('Bot tokeni');
  });

  it('tiklanish o‘zi tekshirilmasa (TELEGRAM_RECOVERY_SECONDS=0) — «o‘zi yuboriladi» deyilmaydi', async () => {
    const [alert] = await setup({ status: BOT_REMOVED, automatic: false }).alerts();
    expect(alert!.message).toContain('guruhga yetmagan 1 ta xabar tuzatilgach navbatdagi xabar yoki «Test xabar» bilan yuboriladi');
    expect(alert!.message).not.toContain('oʻzi yuboriladi');
  });

  it('Telegram javob bermayapti (5xx) — eskirgan «keyinroq qayta yuboriladi» qo‘shimchasisiz', async () => {
    const [alert] = await setup({ status: failing(502, { description: 'Bad Gateway' }, 6 * MINUTE) }).alerts();
    expect(alert!.message).toBe(
      'Telegram vaqtincha ishlamayapti (xato 502). Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach oʻzi yuboriladi',
    );
  });
});

describe('Buyurtmalar sahifasi: yangi buyurtma xabari guruhga boryaptimi', () => {
  const ok: TelegramStatus = { ...BOT_REMOVED, state: 'OK', errorKind: null, errorMessage: null, failingSince: null };

  it('ON / OFF / NOT_CONFIGURED / FAILING', async () => {
    expect(await setup({ status: ok }).newOrdersDelivery()).toBe('ON');
    expect(await setup({ status: BOT_REMOVED, settings: { notifyNewOrder: false } }).newOrdersDelivery()).toBe('OFF');
    expect(await setup({ status: ok, settings: { chatId: null } }).newOrdersDelivery()).toBe('NOT_CONFIGURED');
    expect(await setup({ status: ok, settings: { tokenSource: null } }).newOrdersDelivery()).toBe('NOT_CONFIGURED');
    expect(await setup({ status: ok, settings: { tokenUnreadable: true } }).newOrdersDelivery()).toBe('NOT_CONFIGURED');
    expect(await setup({ status: BOT_REMOVED }).newOrdersDelivery()).toBe('FAILING');
    expect(await setup({ status: RATE_LIMITED(6 * MINUTE) }).newOrdersDelivery()).toBe('FAILING');
  });

  it('ogohlantirish chiqmagan holat — FAILING emas (sarlavha tepadagi qizil ogohlantirish bilan bir xil)', async () => {
    expect(await setup({ status: RATE_LIMITED(MINUTE) }).newOrdersDelivery()).toBe('ON');
  });
});
