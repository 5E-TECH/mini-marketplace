import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, JobType, Queue } from 'bullmq';
import type { Env } from '../config/env.js';
import { ORDERS_QUEUE, OrderJob } from '../orders/orders.constants.js';
import { TELEGRAM_QUEUE, type TelegramMessageJob } from '../telegram/telegram.queue.js';
import { TelegramService, type TelegramStatus } from '../telegram/telegram.service.js';

/** Telegram tiklanganini tekshirish navbati (jadval bo'yicha, bir vaqtda bitta ishchida) */
export const TELEGRAM_RECOVERY_QUEUE = 'telegram-recovery';
const RECOVERY_SCHEDULER = 'telegram-recovery-check';

/** Yaratilganiga bundan ko'p bo'lgan xabarlar qayta yuborilmaydi — guruh eski xabarlar bilan to'lib ketmasin */
const RESEND_WINDOW_MS = 24 * 3600_000;
const RESEND_LIMIT = 500;
/** Tiklanishni tekshirish oralig'i: uzilish qancha uzoq bo'lsa, shuncha siyrak — 1 daqiqadan 10 daqiqagacha */
const PROBE_MIN_MS = 60_000;
const PROBE_MAX_MS = 10 * 60_000;

type OrderNotifyJob = Job<{ orderId: number }>;
/** Guruhga ketadigan xabar: yangi buyurtma yoki guruhga yuboriladigan xabar («qoldiq kam») */
type GroupJob = OrderNotifyJob | Job<TelegramMessageJob>;

export interface UndeliveredSummary {
  /** Guruhga hali yetmagan xabarlar: navbatda turgan, qayta urinilayotgan va yiqilganlar (oxirgi 24 soatdagisi) */
  total: number;
  /** Shundan yangi buyurtma xabarlari */
  orders: number;
}

/** Tekshiruv natijasi (log va testlar uchun) */
export type RecoveryProbeResult = 'ok' | 'not-configured' | 'wait' | 'busy' | 'nothing' | 'sent';

/**
 * Tiklanishni tekshirishdan oldin oxirgi xatodan beri kutiladigan vaqt: uzilish davomiyligining choragi
 * (1–10 daqiqa), 429 da — Telegram aytgan vaqtdan oldin emas. Xato yozilmagan bo'lsa (token yoki guruh
 * almashtirilib, holat «nomaʼlum») — kutilmaydi.
 */
export function recoveryDelayMs(status: TelegramStatus, now = Date.now()): number {
  if (!status.lastFailureAt) return 0;
  const failingFor = now - Date.parse(status.failingSince ?? status.lastFailureAt);
  const delay = Math.min(Math.max(failingFor / 4, PROBE_MIN_MS), PROBE_MAX_MS);
  return status.retryAfterSeconds ? Math.max(delay, (status.retryAfterSeconds + 1) * 1_000) : delay;
}

const isOrderJob = (job: GroupJob): job is OrderNotifyJob => job.name === OrderJob.NotifyNew;

/**
 * Telegram ishlamay qolganda (bot guruhdan chiqarilgan, token bekor qilingan, Telegram cheklagan yoki javob bermayapti)
 * guruhga ketmay qolgan xabarlar — yangi buyurtma va «qoldiq kam» — navbatda kutib yoki «yiqilgan» bo'lib turadi.
 * Ular hech kim hech narsa bosmasdan yetkaziladi: jadval bo'yicha tekshiruv (`probe`) eng eski xabarni siyrak-siyrak
 * yuborib ko'radi; guruhga yuborish yana ishlay boshlaganda (shu tekshiruv, test xabar yoki navbatdagi xabar)
 * qolganlari darhol qayta yuboriladi. Xabar yo'qolmaydi va ikki marta ketmaydi (vazifa bitta, buyurtmada belgi bor).
 * Faqat haqiqatan yetmaganlari: bildirishnoma o'chiq paytdagi buyurtmalar yuborilmaydi; parol tiklash kodlari ham (eskirgan).
 */
@Injectable()
export class UndeliveredMessagesService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger('Telegram');

  constructor(
    private readonly telegram: TelegramService,
    private readonly config: ConfigService<Env, true>,
    @InjectQueue(ORDERS_QUEUE) private readonly orders: Queue<{ orderId: number }>,
    @InjectQueue(TELEGRAM_QUEUE) private readonly messages: Queue<TelegramMessageJob>,
    @InjectQueue(TELEGRAM_RECOVERY_QUEUE) private readonly recovery: Queue,
  ) {}

  /** Tiklanish o'zi tekshiriladimi (`TELEGRAM_RECOVERY_SECONDS` > 0; testlarda o'chiq — ular `probe` ni o'zi chaqiradi) */
  get automatic(): boolean {
    return this.config.get('TELEGRAM_RECOVERY_SECONDS', { infer: true }) > 0;
  }

  onModuleInit() {
    this.telegram.onRecovered(() => this.resend());
  }

  async onApplicationBootstrap() {
    const seconds = this.config.get('TELEGRAM_RECOVERY_SECONDS', { infer: true });
    try {
      if (seconds > 0) {
        await this.recovery.upsertJobScheduler(RECOVERY_SCHEDULER, { every: seconds * 1_000 }, { name: 'check', opts: { removeOnComplete: true, removeOnFail: 100 } });
      } else {
        await this.recovery.removeJobScheduler(RECOVERY_SCHEDULER);
      }
    } catch (error) {
      this.logger.warn(`Telegram tiklanishini tekshirish jadvali ishga tushmadi: ${(error as Error).message}`);
    }
  }

  /** Guruhga yuborish yana ishladi: yiqilganlar qayta navbatga, keyingi urinishni kutayotganlar — darhol */
  async resend(): Promise<number> {
    const { failed, delayed } = await this.undelivered();
    const moved = [
      ...(await this.each(failed, (job) => job.retry('failed', { resetAttemptsMade: true, resetAttemptsStarted: true }))),
      ...(await this.each(delayed, (job) => job.promote())),
    ];
    const orders = moved.filter(isOrderJob).length;
    if (moved.length) this.logger.log(`Telegram tiklandi — yuborilmay qolgan ${moved.length} ta xabar qayta yuborilmoqda (${orders} ta buyurtma)`);
    return moved.length;
  }

  /**
   * Jadval bo'yicha tekshiruv (har `TELEGRAM_RECOVERY_SECONDS`): guruhga yuborish ishlamay turganda (yoki token/guruh
   * almashtirilib, holat «nomaʼlum» bo'lganda) guruhga yetmagan eng eski xabar bitta urinish bilan yuboriladi.
   * Yetib borsa — holat OK, qolganlari darhol yuboriladi (`resend`) va ogohlantirish yo'qoladi.
   * Telegram'ga so'rov siyrak: oxirgi xatodan beri `recoveryDelayMs` o'tmaguncha va boshqa xabar yuborilayotgan
   * paytda tekshirilmaydi. Yetmagan xabar bo'lmasa — so'rov ham yo'q.
   */
  async probe(now = Date.now()): Promise<RecoveryProbeResult> {
    const status = await this.telegram.status();
    if (status.state === 'OK') return 'ok';
    const settings = await this.telegram.settings();
    if (!settings.tokenSource || !settings.chatId) return 'not-configured';
    if (status.lastFailureAt && now - Date.parse(status.lastFailureAt) < recoveryDelayMs(status, now)) return 'wait';

    const { failed, delayed, pending } = await this.undelivered(now);
    if (pending.length) return 'busy';
    const oldest = [...failed, ...delayed].sort((a, b) => a.timestamp - b.timestamp)[0];
    if (!oldest) return 'nothing';
    // Bitta urinish: yiqilgani urinishlari tiklanmasdan qaytariladi (yana yiqilsa — keyingi tekshiruvgacha turadi),
    // kutayotgani navbatdagi oraliqni kutmay yuboriladi
    const moved = await this.each([oldest], (job) => (failed.includes(job) ? job.retry('failed') : job.promote()));
    return moved.length ? 'sent' : 'nothing';
  }

  /** Ogohlantirish matni uchun: guruhga hali yetmagan xabarlar soni */
  async summary(): Promise<UndeliveredSummary> {
    const { failed, delayed, pending } = await this.undelivered();
    const all = [...failed, ...delayed, ...pending];
    return { total: all.length, orders: all.filter(isOrderJob).length };
  }

  /** Guruhga ketadigan vazifalar holati bo'yicha; yiqilgan va kutayotganlari — oxirgi 24 soatda yaratilganlari */
  private async undelivered(now = Date.now()): Promise<{ failed: GroupJob[]; delayed: GroupJob[]; pending: GroupJob[] }> {
    const recent = (job: GroupJob) => job.timestamp >= now - RESEND_WINDOW_MS;
    const [failed, delayed, pending] = await Promise.all([this.groupJobs(['failed']), this.groupJobs(['delayed']), this.groupJobs(['active', 'waiting'])]);
    return { failed: failed.filter(recent), delayed: delayed.filter(recent), pending };
  }

  private async groupJobs(states: JobType[]): Promise<GroupJob[]> {
    const [orders, messages] = await Promise.all([this.orders.getJobs(states, 0, RESEND_LIMIT - 1), this.messages.getJobs(states, 0, RESEND_LIMIT - 1)]);
    // Ro'yxat olinguncha o'chirilgan vazifa `undefined` bo'lib keladi
    const exists = <T>(job: T | undefined): job is T => job !== undefined;
    return [...orders.filter(exists).filter((job) => job.name === OrderJob.NotifyNew), ...messages.filter(exists).filter((job) => !job.data.chatId)];
  }

  /**
   * Har biriga amal; orada holati o'zgargan vazifa (boshqa ishchi allaqachon qayta yubordi yoki u yetib bordi)
   * o'tkazib yuboriladi — qolganlari to'xtab qolmaydi. Amal bajarilganlari qaytadi.
   */
  private async each(jobs: GroupJob[], action: (job: GroupJob) => Promise<void>): Promise<GroupJob[]> {
    const done: GroupJob[] = [];
    for (const job of jobs) {
      try {
        await action(job);
        done.push(job);
      } catch (error) {
        this.logger.debug(`#${job.id} qayta yuborilmadi (holati o'zgargan): ${(error as Error).message}`);
      }
    }
    return done;
  }
}

/** `UndeliveredMessagesService.probe` — jadval bo'yicha, bir vaqtda bitta (bir nechta API nusxasi bo'lsa ham) */
@Processor(TELEGRAM_RECOVERY_QUEUE, { concurrency: 1 })
export class TelegramRecoveryProcessor extends WorkerHost {
  private readonly logger = new Logger('Telegram');
  private lastError = '';

  constructor(private readonly undelivered: UndeliveredMessagesService) {
    super();
  }

  async process(): Promise<RecoveryProbeResult> {
    const result = await this.undelivered.probe();
    if (result === 'sent') this.logger.log('Tiklanishni tekshirish: guruhga yetmagan eng eski xabar qayta yuborildi');
    return result;
  }

  @OnWorkerEvent('failed')
  onFailed(_job: Job | undefined, error: Error) {
    this.logger.warn(`Telegram tiklanishini tekshirish bajarilmadi: ${error.message}`);
  }

  @OnWorkerEvent('error')
  onError(error: Error) {
    if (error.message === this.lastError) return;
    this.lastError = error.message;
    this.logger.error(`Navbat ishchisi: ${error.message}`);
  }
}
