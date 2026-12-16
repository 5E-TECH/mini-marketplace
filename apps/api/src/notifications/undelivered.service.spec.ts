import type { ConfigService } from '@nestjs/config';
import type { JobType, Queue } from 'bullmq';
import { vi } from 'vitest';
import type { Env } from '../config/env.js';
import { OrderJob } from '../orders/orders.constants.js';
import { TelegramErrorKind, telegramError } from '../telegram/telegram.errors.js';
import type { TelegramService, TelegramSettings, TelegramStatus } from '../telegram/telegram.service.js';
import { recoveryDelayMs, UndeliveredMessagesService } from './undelivered.service.js';

const NOW = Date.now();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MINUTE = 60_000;

const STATUS: TelegramStatus = {
  state: 'UNKNOWN',
  errorKind: null,
  errorMessage: null,
  failingSince: null,
  lastSuccessAt: null,
  lastFailureAt: null,
  retryAfterSeconds: null,
};
const failing = (patch: Partial<TelegramStatus> = {}): TelegramStatus => ({
  ...STATUS,
  state: 'FAILING',
  errorKind: TelegramErrorKind.BotRemoved,
  errorMessage: 'Bot guruhdan chiqarilgan',
  failingSince: ago(30 * MINUTE),
  lastFailureAt: ago(20 * MINUTE),
  ...patch,
});

interface FakeJob {
  id: string;
  name: string;
  data: { orderId?: number; chatId?: string; text?: string };
  timestamp: number;
  /** Oxirgi urinish (yiqilganda — `finishedOn`, kutayotganda — `processedOn`) */
  finishedOn?: number;
  processedOn?: number;
  state: JobType;
  retry: ReturnType<typeof vi.fn>;
  promote: ReturnType<typeof vi.fn>;
}

let sequence = 0;
function job(state: JobType, options: { name?: string; data?: FakeJob['data']; age?: number; triedAgo?: number } = {}): FakeJob {
  const id = `job-${++sequence}`;
  const tried = options.triedAgo === undefined ? undefined : NOW - options.triedAgo;
  return {
    id,
    name: options.name ?? OrderJob.NotifyNew,
    data: options.data ?? { orderId: sequence },
    timestamp: NOW - (options.age ?? MINUTE),
    ...(state === 'failed' ? { finishedOn: tried } : { processedOn: tried }),
    state,
    retry: vi.fn(() => Promise.resolve()),
    promote: vi.fn(() => Promise.resolve()),
  };
}
const lowStock = (state: JobType, options: { age?: number; triedAgo?: number } = {}) => job(state, { name: 'message', data: { text: 'Qoldiq kam' }, ...options });

function queue(jobs: FakeJob[]) {
  const getJobs = vi.fn((states: JobType[]) => Promise.resolve(jobs.filter((item) => states.includes(item.state))));
  return { queue: { getJobs } as unknown as Queue, getJobs };
}

function setup(
  options: {
    status?: TelegramStatus;
    orders?: FakeJob[];
    messages?: FakeJob[];
    configured?: boolean;
    notifyNewOrder?: boolean;
    recoverySeconds?: number;
    check?: () => Promise<void>;
  } = {},
) {
  const settings: Partial<TelegramSettings> = {
    notifyNewOrder: options.notifyNewOrder ?? true,
    ...(options.configured === false ? { tokenSource: null, chatId: null } : { tokenSource: 'settings', chatId: '-1001111111111' }),
  };
  const checkGroup = vi.fn(options.check ?? (() => Promise.resolve()));
  const telegram = {
    status: vi.fn(() => Promise.resolve(options.status ?? failing())),
    settings: vi.fn(() => Promise.resolve(settings)),
    onRecovered: vi.fn(),
    checkGroup,
  } as unknown as TelegramService;
  const config = { get: () => options.recoverySeconds ?? 30 } as unknown as ConfigService<Env, true>;
  const orders = queue(options.orders ?? []);
  const messages = queue(options.messages ?? []);
  const upsertJobScheduler = vi.fn();
  const removeJobScheduler = vi.fn();
  const recovery = { upsertJobScheduler, removeJobScheduler } as unknown as Queue;
  const service = new UndeliveredMessagesService(telegram, config, orders.queue as never, messages.queue as never, recovery);
  return { service, getOrders: orders.getJobs, upsertJobScheduler, removeJobScheduler, checkGroup };
}

const moved = (jobs: FakeJob[]) => jobs.filter((item) => item.retry.mock.calls.length || item.promote.mock.calls.length).map((item) => item.id);
const OK: TelegramStatus = { ...STATUS, state: 'OK', lastSuccessAt: ago(MINUTE) };

describe('Tiklanishni tekshirish oralig‘i (m4-rv-01)', () => {
  it('uzilish davomiyligining choragi, 1 daqiqadan 10 daqiqagacha', () => {
    const at = (failingFor: number) => recoveryDelayMs(failing({ failingSince: ago(failingFor), lastFailureAt: ago(0) }), NOW);
    expect(at(2 * MINUTE)).toBe(MINUTE);
    expect(at(20 * MINUTE)).toBe(5 * MINUTE);
    expect(at(3 * 3600_000)).toBe(10 * MINUTE);
  });

  it('429 — Telegram aytgan vaqtdan oldin emas; xato yozilmagan bo‘lsa (sozlama almashtirilgan) kutilmaydi', () => {
    expect(recoveryDelayMs(failing({ errorKind: TelegramErrorKind.RateLimited, retryAfterSeconds: 900, failingSince: ago(6 * MINUTE) }), NOW)).toBe(901_000);
    expect(recoveryDelayMs(STATUS, NOW)).toBe(0);
  });
});

describe('UndeliveredMessagesService.probe — Telegram qaytganda hech kim bosmasdan yetkazish (m4-rv-01)', () => {
  it('bot ulanmagan — navbatga ham, Telegram’ga ham tegilmaydi; holat OK va yetmagan xabar yo‘q — hech narsa', async () => {
    const stuck = job('failed');
    expect(await setup({ orders: [stuck], configured: false }).service.probe(NOW)).toBe('not-configured');
    expect(moved([stuck])).toEqual([]);
    const ok = setup({ status: OK, orders: [job('delayed')] });
    expect(await ok.service.probe(NOW)).toBe('ok');
    expect(ok.checkGroup).not.toHaveBeenCalled();
  });

  it('oxirgi xatodan beri yetarli vaqt o‘tmagan — kutadi (Telegram’ga so‘rov yo‘q)', async () => {
    const stuck = job('failed');
    const { service, checkGroup } = setup({ status: failing({ failingSince: ago(10 * MINUTE), lastFailureAt: ago(30_000) }), orders: [stuck] });
    expect(await service.probe(NOW)).toBe('wait');
    expect(moved([stuck])).toEqual([]);
    expect(checkGroup).not.toHaveBeenCalled();
  });

  it('boshqa xabar hozir yuborilayotgan bo‘lsa — u o‘zi tekshiradi, ortiqcha so‘rov yo‘q', async () => {
    const stuck = job('failed');
    const { service } = setup({ orders: [stuck], messages: [lowStock('waiting')] });
    expect(await service.probe(NOW)).toBe('busy');
    expect(moved([stuck])).toEqual([]);
  });

  it('eng uzoq urinilmagan yetmagan xabar — bitta urinish (yiqilgani urinishlari tiklanmasdan); qolganlari va boshqalar tegilmaydi', async () => {
    const newest = job('delayed', { age: 2 * MINUTE, triedAgo: MINUTE });
    const oldest = job('failed', { age: 3 * 3600_000, triedAgo: 3 * 3600_000 });
    const expired = job('failed', { age: 25 * 3600_000, triedAgo: 25 * 3600_000 });
    const stock = lowStock('failed', { age: 3600_000, triedAgo: 3600_000 });
    const resetCode = job('failed', { name: 'message', data: { chatId: '5550001', text: 'kod' }, age: 4 * 3600_000, triedAgo: 4 * 3600_000 });
    const { service } = setup({ orders: [newest, oldest, expired], messages: [stock, resetCode] });
    expect(await service.probe(NOW)).toBe('sent');
    expect(moved([newest, oldest, expired, stock, resetCode])).toEqual([oldest.id]);
    expect(oldest.retry).toHaveBeenCalledWith('failed');
  });

  it('bitta xabar qayta-qayta yiqilsa (o‘sha xabarga xos sabab) — keyingi tekshiruv orqasidagi buyurtmani sinaydi, u to‘xtab qolmaydi', async () => {
    // Eng eski xabar hozirgina yana yiqildi; yangiroq buyurtma xabari esa ancha oldin urinilgan
    const stubborn = lowStock('failed', { age: 5 * 3600_000, triedAgo: 2 * MINUTE });
    const order = job('failed', { age: 3600_000, triedAgo: 50 * MINUTE });
    const { service } = setup({ orders: [order], messages: [stubborn] });
    expect(await service.probe(NOW)).toBe('sent');
    expect(moved([stubborn, order])).toEqual([order.id]);
  });

  it('eng eskisi navbatdagi urinishni kutayotgan bo‘lsa — kutmay yuboriladi (429 dan keyin 10 daqiqagacha kutib qolmaydi)', async () => {
    const waiting = job('delayed', { age: 6 * MINUTE, triedAgo: 3 * MINUTE });
    const { service } = setup({
      status: failing({ errorKind: TelegramErrorKind.RateLimited, retryAfterSeconds: 3, failingSince: ago(6 * MINUTE), lastFailureAt: ago(3 * MINUTE) }),
      orders: [waiting],
    });
    expect(await service.probe(NOW)).toBe('sent');
    expect(waiting.promote).toHaveBeenCalledTimes(1);
  });

  it('token yoki guruh almashtirilgan (holat «nomaʼlum») — yiqilganlar darhol sinab ko‘riladi', async () => {
    const stuck = job('failed');
    const { service } = setup({ status: STATUS, orders: [stuck] });
    expect(await service.probe(NOW)).toBe('sent');
    expect(stuck.retry).toHaveBeenCalledTimes(1);
  });

  it('yangi buyurtma bildirishnomasi o‘chirilgan — buyurtma xabarlari sinalmaydi (ishchi ularni yubormay tugatib yuborardi)', async () => {
    const order = job('failed');
    const { service, checkGroup } = setup({ orders: [order], notifyNewOrder: false });
    expect(await service.probe(NOW)).toBe('recovered');
    expect(moved([order])).toEqual([]);
    expect(checkGroup).toHaveBeenCalledTimes(1);
  });

  it('xato bor, yetmagan xabar qolmagan (24 soatdan eski) — xabarsiz tekshiruv: bot qaytarilgan bo‘lsa ogohlantirish o‘zi yo‘qoladi', async () => {
    const old = job('failed', { age: 25 * 3600_000, triedAgo: 25 * 3600_000 });
    const { service, checkGroup } = setup({ orders: [old] });
    expect(await service.probe(NOW)).toBe('recovered');
    expect(checkGroup).toHaveBeenCalledTimes(1);
    expect(moved([old])).toEqual([]);
  });

  it('xabarsiz tekshiruv o‘tmadi (bot hali guruhda emas) — «failing», keyingi tekshiruv kutadi', async () => {
    const { service } = setup({ check: () => Promise.reject(telegramError(403, { description: 'Forbidden: bot was kicked from the supergroup chat' })) });
    expect(await service.probe(NOW)).toBe('failing');
    const other = setup({ check: () => Promise.reject(new Error('Redis yo‘q')) });
    await expect(other.service.probe(NOW)).rejects.toThrow('Redis yo‘q');
  });

  it('holat «nomaʼlum», yetmagan xabar yo‘q — Telegram’ga so‘rov yo‘q (xato yozilmagan)', async () => {
    const { service, checkGroup } = setup({ status: STATUS });
    expect(await service.probe(NOW)).toBe('nothing');
    expect(checkGroup).not.toHaveBeenCalled();
  });
});

describe('UndeliveredMessagesService.resend — Telegram cheklovi doirasida (daqiqada ~20 ta xabar guruhga)', () => {
  it('tiklanganda: avval yiqilganlar (urinishlari tiklanib), keyin kutayotganlar — eng eskisidan; biri yiqilsa qolganlari to‘xtamaydi', async () => {
    const failed = job('failed', { age: 2 * MINUTE });
    const raced = job('failed', { age: 3 * MINUTE });
    raced.retry.mockRejectedValueOnce(new Error('Job is not in the failed state'));
    const delayed = lowStock('delayed', { age: 10 * MINUTE });
    const { service } = setup({ orders: [raced, failed], messages: [delayed] });
    expect(await service.resend({ errorKind: TelegramErrorKind.Network })).toBe(2);
    expect(failed.retry).toHaveBeenCalledWith('failed', { resetAttemptsMade: true, resetAttemptsStarted: true });
    expect(delayed.promote).toHaveBeenCalledTimes(1);
  });

  it('429 dan keyin — kutayotganlar oldinga surilmaydi (oraliqlari Telegram aytgan vaqtni hisobga olgan), yiqilganlar qaytadi', async () => {
    const waiting = [job('delayed'), job('delayed'), lowStock('delayed')];
    const failed = job('failed');
    const { service } = setup({ orders: [...waiting.slice(0, 2), failed], messages: waiting.slice(2) });
    expect(await service.resend({ errorKind: TelegramErrorKind.RateLimited })).toBe(1);
    for (const item of waiting) expect(item.promote).not.toHaveBeenCalled();
    expect(moved([failed])).toEqual([failed.id]);
  });

  it('uzoq uzilishdan keyin 12 ta yiqilgan — birdaniga emas: 5 tadan, kamida 30 soniya oraliq bilan, eng eskisidan', async () => {
    const stuck = Array.from({ length: 12 }, (_, index) => job('failed', { age: (12 - index) * MINUTE }));
    const { service } = setup({ status: OK, orders: [...stuck].reverse() });
    expect(await service.resend({ errorKind: TelegramErrorKind.BotRemoved })).toBe(5);
    expect(moved(stuck)).toEqual(stuck.slice(0, 5).map((item) => item.id));

    // Holat OK — qolganlarini tekshiruv yuboradi, lekin oldingi to'plamdan 30 soniya o'tmaguncha emas
    for (const item of stuck.slice(0, 5)) item.state = 'completed';
    expect(await service.probe(Date.now() + 10_000)).toBe('wait');
    expect(moved(stuck)).toHaveLength(5);
    expect(await service.probe(Date.now() + 31_000)).toBe('sent');
    expect(moved(stuck)).toEqual(stuck.slice(0, 10).map((item) => item.id));
    for (const item of stuck.slice(5, 10)) item.state = 'completed';
    expect(await service.probe(Date.now() + 62_000)).toBe('sent');
    expect(moved(stuck)).toHaveLength(12);
    // Hammasi ketdi
    for (const item of stuck) item.state = 'completed';
    expect(await service.probe(Date.now() + 93_000)).toBe('ok');
  });

  it('holat OK, oldingi to‘plam hali yuborilayotgan bo‘lsa — keyingisi kutadi', async () => {
    const { service } = setup({ status: OK, orders: [job('failed'), job('waiting')] });
    expect(await service.probe(NOW)).toBe('busy');
  });
});

describe('UndeliveredMessagesService.summary va jadval', () => {
  it('ogohlantirish uchun son: kutayotgan, yuborilayotgan va yiqilganlar; 24 soatdan eski yiqilganlar alohida; shaxsiy chat xabarlari emas', async () => {
    const { service } = setup({
      orders: [job('failed'), job('delayed'), job('waiting'), job('failed', { age: 25 * 3600_000 })],
      messages: [lowStock('failed'), job('failed', { name: 'message', data: { chatId: '5550001', text: 'kod' } })],
    });
    expect(await service.summary({ notifyNewOrder: true })).toEqual({ total: 4, orders: 3, expired: 1 });
    // Yangi buyurtma bildirishnomasi o'chirilgan — buyurtma xabarlari «yuboriladi» deb sanalmaydi
    expect(await service.summary({ notifyNewOrder: false })).toEqual({ total: 1, orders: 0, expired: 0 });
  });

  it('jadval: TELEGRAM_RECOVERY_SECONDS bo‘yicha; 0 — o‘chiq', async () => {
    const on = setup({ recoverySeconds: 30 });
    await on.service.onApplicationBootstrap();
    expect(on.upsertJobScheduler).toHaveBeenCalledWith('telegram-recovery-check', { every: 30_000 }, expect.objectContaining({ name: 'check' }));
    expect(on.service.automatic).toBe(true);
    const off = setup({ recoverySeconds: 0 });
    await off.service.onApplicationBootstrap();
    expect(off.removeJobScheduler).toHaveBeenCalledWith('telegram-recovery-check');
    expect(off.service.automatic).toBe(false);
  });
});
