import type { ConfigService } from '@nestjs/config';
import type { JobType, Queue } from 'bullmq';
import { vi } from 'vitest';
import type { Env } from '../config/env.js';
import { OrderJob } from '../orders/orders.constants.js';
import { TelegramErrorKind } from '../telegram/telegram.errors.js';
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
  state: JobType;
  retry: ReturnType<typeof vi.fn>;
  promote: ReturnType<typeof vi.fn>;
}

let sequence = 0;
function job(state: JobType, options: { name?: string; data?: FakeJob['data']; age?: number } = {}): FakeJob {
  const id = `job-${++sequence}`;
  return {
    id,
    name: options.name ?? OrderJob.NotifyNew,
    data: options.data ?? { orderId: sequence },
    timestamp: NOW - (options.age ?? MINUTE),
    state,
    retry: vi.fn(() => Promise.resolve()),
    promote: vi.fn(() => Promise.resolve()),
  };
}

function queue(jobs: FakeJob[]) {
  const getJobs = vi.fn((states: JobType[]) => Promise.resolve(jobs.filter((item) => states.includes(item.state))));
  return { queue: { getJobs } as unknown as Queue, getJobs };
}

function setup(options: { status?: TelegramStatus; orders?: FakeJob[]; messages?: FakeJob[]; configured?: boolean; recoverySeconds?: number } = {}) {
  const settings: Partial<TelegramSettings> =
    options.configured === false ? { tokenSource: null, chatId: null } : { tokenSource: 'settings', chatId: '-1001111111111' };
  const telegram = {
    status: vi.fn(() => Promise.resolve(options.status ?? failing())),
    settings: vi.fn(() => Promise.resolve(settings)),
    onRecovered: vi.fn(),
  } as unknown as TelegramService;
  const config = { get: () => options.recoverySeconds ?? 30 } as unknown as ConfigService<Env, true>;
  const orders = queue(options.orders ?? []);
  const messages = queue(options.messages ?? []);
  const upsertJobScheduler = vi.fn();
  const removeJobScheduler = vi.fn();
  const recovery = { upsertJobScheduler, removeJobScheduler } as unknown as Queue;
  const service = new UndeliveredMessagesService(telegram, config, orders.queue as never, messages.queue as never, recovery);
  return { service, getOrders: orders.getJobs, upsertJobScheduler, removeJobScheduler };
}

const moved = (jobs: FakeJob[]) => jobs.filter((item) => item.retry.mock.calls.length || item.promote.mock.calls.length).map((item) => item.id);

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
  it('holat OK yoki bot ulanmagan — navbatga ham, Telegram’ga ham tegilmaydi', async () => {
    const stuck = job('failed');
    const ok = setup({ status: { ...STATUS, state: 'OK' }, orders: [stuck] });
    expect(await ok.service.probe(NOW)).toBe('ok');
    expect(ok.getOrders).not.toHaveBeenCalled();
    expect(await setup({ orders: [stuck], configured: false }).service.probe(NOW)).toBe('not-configured');
    expect(moved([stuck])).toEqual([]);
  });

  it('oxirgi xatodan beri yetarli vaqt o‘tmagan — kutadi (Telegram’ga so‘rov yo‘q)', async () => {
    const stuck = job('failed');
    const { service } = setup({ status: failing({ failingSince: ago(10 * MINUTE), lastFailureAt: ago(30_000) }), orders: [stuck] });
    expect(await service.probe(NOW)).toBe('wait');
    expect(moved([stuck])).toEqual([]);
  });

  it('boshqa xabar hozir yuborilayotgan bo‘lsa — u o‘zi tekshiradi, ortiqcha so‘rov yo‘q', async () => {
    const stuck = job('failed');
    const { service } = setup({ orders: [stuck], messages: [job('waiting', { name: 'message', data: { text: 'Qoldiq kam' } })] });
    expect(await service.probe(NOW)).toBe('busy');
    expect(moved([stuck])).toEqual([]);
  });

  it('eng eski yetmagan xabar — bitta urinish (yiqilgani urinishlari tiklanmasdan); qolganlari va boshqalar tegilmaydi', async () => {
    const newest = job('delayed', { age: 2 * MINUTE });
    const oldest = job('failed', { age: 3 * 3600_000 });
    const expired = job('failed', { age: 25 * 3600_000 });
    const lowStock = job('failed', { name: 'message', data: { text: 'Qoldiq kam' }, age: 3600_000 });
    const resetCode = job('failed', { name: 'message', data: { chatId: '5550001', text: 'kod' }, age: 4 * 3600_000 });
    const { service } = setup({ orders: [newest, oldest, expired], messages: [lowStock, resetCode] });
    expect(await service.probe(NOW)).toBe('sent');
    expect(moved([newest, oldest, expired, lowStock, resetCode])).toEqual([oldest.id]);
    expect(oldest.retry).toHaveBeenCalledWith('failed');
  });

  it('eng eskisi navbatdagi urinishni kutayotgan bo‘lsa — kutmay yuboriladi (429 dan keyin 10 daqiqagacha kutib qolmaydi)', async () => {
    const waiting = job('delayed', { age: 6 * MINUTE });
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

  it('yetmagan xabar yo‘q — so‘rov ham yo‘q', async () => {
    expect(await setup().service.probe(NOW)).toBe('nothing');
  });
});

describe('UndeliveredMessagesService.resend va summary', () => {
  it('tiklanganda: yiqilganlar urinishlari tiklanib qayta navbatga, kutayotganlar darhol; biri yiqilsa qolganlari to‘xtamaydi', async () => {
    const failed = job('failed');
    const raced = job('failed');
    raced.retry.mockRejectedValueOnce(new Error('Job is not in the failed state'));
    const delayed = job('delayed', { name: 'message', data: { text: 'Qoldiq kam' } });
    const { service } = setup({ orders: [raced, failed], messages: [delayed] });
    expect(await service.resend()).toBe(2);
    expect(failed.retry).toHaveBeenCalledWith('failed', { resetAttemptsMade: true, resetAttemptsStarted: true });
    expect(delayed.promote).toHaveBeenCalledTimes(1);
  });

  it('ogohlantirish uchun son: kutayotgan, yuborilayotgan va yiqilganlar (24 soatdan eskisi va shaxsiy chat xabarlari emas)', async () => {
    const { service } = setup({
      orders: [job('failed'), job('delayed'), job('waiting'), job('failed', { age: 25 * 3600_000 })],
      messages: [job('failed', { name: 'message', data: { text: 'Qoldiq kam' } }), job('failed', { name: 'message', data: { chatId: '5550001', text: 'kod' } })],
    });
    expect(await service.summary()).toEqual({ total: 4, orders: 3 });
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
