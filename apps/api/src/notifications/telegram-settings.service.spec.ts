import { vi } from 'vitest';
import type { AuditService } from '../audit/audit.service.js';
import { TelegramErrorKind, telegramError } from '../telegram/telegram.errors.js';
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

function setup(options: { settings?: Partial<TelegramSettings>; status: TelegramStatus; undelivered?: Partial<UndeliveredSummary>; automatic?: boolean }) {
  const telegram = {
    settings: () => Promise.resolve({ ...SETTINGS, ...options.settings }),
    status: () => Promise.resolve(options.status),
  } as unknown as TelegramService;
  const undelivered = {
    summary: vi.fn(() => Promise.resolve({ total: 1, orders: 1, expired: 0, ...options.undelivered })),
    automatic: options.automatic ?? true,
  } as unknown as UndeliveredMessagesService;
  const lowStock = { threshold: () => Promise.resolve(3) } as unknown as LowStockService;
  return new TelegramSettingsService(telegram, lowStock, {} as AuditService, undelivered);
}
const WINDOW = ' (24 soatdan eskilari yuborilmaydi)';
const NETWORK = (failingFor: number) => ({ ...failing(502, null, failingFor), errorKind: TelegramErrorKind.Network, errorMessage: 'Telegram bilan aloqa yoʻq (javob kelmadi)' });

describe('Telegram ogohlantirishi tizim hozir nima qilayotganini aytadi (m4-rv-01)', () => {
  it('429 besh daqiqadan oshdi — «3 soniyadan keyin qayta yuboriladi» emas: yetmagan xabarlar soni va Telegram qaytgach o‘zi yuborilishi', async () => {
    const [alert] = await setup({ status: RATE_LIMITED(6 * MINUTE) }).alerts();
    expect(alert).toMatchObject({ code: 'TELEGRAM_RATE_LIMITED', level: 'error', title: 'Telegram xabarlari yuborilmayapti', selfHealing: true });
    expect(alert!.message).toBe(
      `Telegram guruhga yuborishni vaqtincha cheklayapti (juda koʻp soʻrov). Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach oʻzi yuboriladi${WINDOW}`,
    );
    expect(alert!.message).not.toMatch(/soniya/);
  });

  it('Sozlamalar › Telegram kartasi ham xuddi shu matnni oladi (Administrator Sozlamalarda tepadagi ogohlantirishni ko‘rmaydi): eskirgan «3 soniya» va «tuzatilgach» yo‘q', async () => {
    const limited = RATE_LIMITED(6 * MINUTE);
    const service = setup({ status: limited });
    const { status } = await service.view();
    expect(status.error).toEqual({
      kind: 'RATE_LIMITED',
      message: 'Telegram guruhga yuborishni vaqtincha cheklayapti (juda koʻp soʻrov)',
      since: limited.failingSince,
      note: `Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach oʻzi yuboriladi${WINDOW}`,
    });
    const [alert] = await service.alerts();
    expect(alert!.message).toBe(`${status.error!.message}. ${status.error!.note}`);
    expect(JSON.stringify(status.error)).not.toMatch(/soniya|tuzatilgach/);
    // Hali 5 daqiqa bo'lmagan bo'lsa ham kartada shu (u yerda darhol ko'rinadi)
    expect((await setup({ status: RATE_LIMITED(MINUTE) }).view()).status.error!.note).toContain('oʻzi yuboriladi');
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
    expect(alert!.message).toBe(`${BOT_REMOVED.errorMessage}. Buyurtmalar saqlanmoqda, guruhga yetmagan 2 ta xabar tuzatilgach oʻzi yuboriladi${WINDOW}`);
  });

  it('token bekor qilingan (401), yetmagan xabar yo‘q — keyingilari ham bormasligi aytiladi, qayta yuborish va’da qilinmaydi', async () => {
    const status = failing(401, { description: 'Unauthorized' }, MINUTE);
    const [alert] = await setup({ status, undelivered: { total: 0, orders: 0 } }).alerts();
    expect(alert!.message).toBe(`${status.errorMessage}. Buyurtmalar saqlanmoqda, lekin tuzatilmaguncha yangilarining xabari guruhga bormaydi`);
    expect(alert!.message).toContain('Bot tokeni');
  });

  it('24 soatdan eskirgan xabar — va’da jim yo‘qolmaydi: endi yuborilmasligi aytiladi', async () => {
    const [alert] = await setup({ status: BOT_REMOVED, undelivered: { total: 0, orders: 0, expired: 1 } }).alerts();
    expect(alert!.message).toBe(
      `${BOT_REMOVED.errorMessage}. Buyurtmalar saqlanmoqda, lekin tuzatilmaguncha yangilarining xabari guruhga bormaydi. 1 ta xabar 24 soatdan eskirgani uchun guruhga qayta yuborilmaydi`,
    );
  });

  it('Menejerga «Administratorga xabar bering» kerakmi: 429 — hech qachon; tarmoq/5xx — 1 soatgacha yo‘q, undan keyin kerak (server Telegram’ga chiqa olmayotgan bo‘lishi mumkin)', async () => {
    expect((await setup({ status: NETWORK(10 * MINUTE) }).alerts())[0]).toMatchObject({ code: 'TELEGRAM_NETWORK', selfHealing: true });
    expect((await setup({ status: NETWORK(61 * MINUTE) }).alerts())[0]).not.toHaveProperty('selfHealing');
    expect((await setup({ status: RATE_LIMITED(3 * 3600_000) }).alerts())[0]).toMatchObject({ selfHealing: true });
  });

  it('tiklanish o‘zi tekshirilmasa (TELEGRAM_RECOVERY_SECONDS=0) — «o‘zi yuboriladi» deyilmaydi', async () => {
    const [alert] = await setup({ status: BOT_REMOVED, automatic: false }).alerts();
    expect(alert!.message).toContain('guruhga yetmagan 1 ta xabar tuzatilgach navbatdagi xabar yoki «Test xabar» bilan yuboriladi');
    expect(alert!.message).not.toContain('oʻzi yuboriladi');
  });

  it('Telegram javob bermayapti (5xx) — eskirgan «keyinroq qayta yuboriladi» qo‘shimchasisiz', async () => {
    const [alert] = await setup({ status: failing(502, { description: 'Bad Gateway' }, 6 * MINUTE) }).alerts();
    expect(alert!.message).toBe(
      `Telegram vaqtincha ishlamayapti (xato 502). Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach oʻzi yuboriladi${WINDOW}`,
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
    // Sozlamalardagi token o'qilmadi (AUTH_SECRET almashtirilgan): muhitda zaxira token bo'lmasa — ulanmagan…
    expect(await setup({ status: ok, settings: { tokenUnreadable: true, tokenSource: null } }).newOrdersDelivery()).toBe('NOT_CONFIGURED');
    // …bo'lsa — buyurtmalar o'sha bilan guruhga boryapti (OrdersProcessor bilan bir xil shart)
    expect(await setup({ status: ok, settings: { tokenUnreadable: true, tokenSource: 'env' } }).newOrdersDelivery()).toBe('ON');
    expect(await setup({ status: BOT_REMOVED }).newOrdersDelivery()).toBe('FAILING');
    expect(await setup({ status: RATE_LIMITED(6 * MINUTE) }).newOrdersDelivery()).toBe('FAILING');
  });

  it('ogohlantirish chiqmagan holat — FAILING emas (sarlavha tepadagi qizil ogohlantirish bilan bir xil)', async () => {
    expect(await setup({ status: RATE_LIMITED(MINUTE) }).newOrdersDelivery()).toBe('ON');
  });
});
