import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, JobType, Queue } from 'bullmq';
import type { Env } from '../config/env.js';
import { ORDERS_QUEUE, OrderJob } from '../orders/orders.constants.js';
import { TelegramError, TelegramErrorKind } from '../telegram/telegram.errors.js';
import { TELEGRAM_QUEUE, type TelegramMessageJob } from '../telegram/telegram.queue.js';
import { TelegramService, type TelegramSettings, type TelegramStatus } from '../telegram/telegram.service.js';

/** Telegram tiklanganini tekshirish navbati (jadval bo'yicha, bir vaqtda bitta ishchida) */
export const TELEGRAM_RECOVERY_QUEUE = 'telegram-recovery';
const RECOVERY_SCHEDULER = 'telegram-recovery-check';

/** Yaratilganiga bundan ko'p bo'lgan xabarlar qayta yuborilmaydi — guruh eski xabarlar bilan to'lib ketmasin */
const RESEND_WINDOW_MS = 24 * 3600_000;
const RESEND_LIMIT = 500;
/** Tiklanishni tekshirish oralig'i: uzilish qancha uzoq bo'lsa, shuncha siyrak — 1 daqiqadan 10 daqiqagacha */
const PROBE_MIN_MS = 60_000;
const PROBE_MAX_MS = 10 * 60_000;
/**
 * Yetmagan xabarlar bir yo'la shuncha-shunchadan, kamida shuncha oraliq bilan qayta yuboriladi: Telegram bitta guruhga
 * daqiqada ~20 ta xabar qabul qiladi — uzoq uzilishda to'planib qolganlar birdaniga ketsa, yana 429 bo'lardi
 * (daqiqada ko'pi bilan 10 ta; yangi buyurtmalarga ham joy qoladi)
 */
const RELEASE_BATCH = 5;
const RELEASE_GAP_MS = 30_000;
const RESET_ATTEMPTS = { resetAttemptsMade: true, resetAttemptsStarted: true };

type OrderNotifyJob = Job<{ orderId: number }>;
/** Guruhga ketadigan xabar: yangi buyurtma yoki guruhga yuboriladigan xabar («qoldiq kam») */
type GroupJob = OrderNotifyJob | Job<TelegramMessageJob>;

export interface UndeliveredSummary {
  /** Guruhga hali yetmagan xabarlar: navbatda turgan, qayta urinilayotgan va yiqilganlar (oxirgi 24 soatdagisi) */
  total: number;
  /** Shundan yangi buyurtma xabarlari */
  orders: number;
  /** Yiqilgan, lekin 24 soatdan eski — endi qayta yuborilmaydi (ogohlantirish buni aytadi, jim yo'qolmaydi) */
  expired: number;
}

/** Tekshiruv natijasi (log va testlar uchun) */
export type RecoveryProbeResult = 'ok' | 'not-configured' | 'wait' | 'busy' | 'nothing' | 'sent' | 'recovered' | 'failing';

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
const byAge = (a: GroupJob, b: GroupJob) => a.timestamp - b.timestamp;
/** Oxirgi urinish vaqti (hali urinilmagan bo'lsa — yaratilgan vaqti) */
const lastTried = (job: GroupJob) => job.finishedOn ?? job.processedOn ?? job.timestamp;

/**
 * Telegram ishlamay qolganda (bot guruhdan chiqarilgan, token bekor qilingan, Telegram cheklagan yoki javob bermayapti)
 * guruhga ketmay qolgan xabarlar — yangi buyurtma va «qoldiq kam» — navbatda kutib yoki «yiqilgan» bo'lib turadi.
 * Ular hech kim hech narsa bosmasdan yetkaziladi: jadval bo'yicha tekshiruv (`probe`) yetmagan xabarlardan birini
 * siyrak-siyrak yuborib ko'radi (yetmagan xabar qolmagan bo'lsa — xabarsiz tekshiradi); guruhga yuborish yana ishlay
 * boshlaganda (shu tekshiruv, test xabar yoki navbatdagi xabar) qolganlari Telegram cheklovi doirasida, to'plam-to'plam
 * qayta yuboriladi. Xabar yo'qolmaydi va ikki marta ketmaydi (vazifa bitta, buyurtmada belgi bor).
 * Faqat haqiqatan yetmaganlari: bildirishnoma o'chiq paytdagi buyurtmalar yuborilmaydi; parol tiklash kodlari ham (eskirgan);
 * Telegram aynan o'zini rad etgan xabar (juda uzun) ham — u yiqilmaydi, tugatiladi (orders.queue.ts, telegram.queue.ts).
 */
@Injectable()
export class UndeliveredMessagesService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger('Telegram');
  /** Oxirgi to'plam qachon qayta yuborilgan (`RELEASE_GAP_MS`) */
  private releasedAt = 0;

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
    this.telegram.onRecovered((before) => this.resend(before));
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

  /**
   * Guruhga yuborish yana ishladi (`before` — tiklanishdan oldingi holat): yetmagan xabarlarning eng eskilaridan bir
   * to'plam qayta navbatga, qolganlari — keyingi tekshiruvlarda. 429 dan keyin navbatdagi urinishni kutayotganlar
   * oldinga surilmaydi: ularning oralig'i Telegram aytgan vaqtni hisobga olgan, birdan yuborilsa yana 429 bo'lardi.
   */
  async resend(before: Pick<TelegramStatus, 'errorKind'> = { errorKind: null }): Promise<number> {
    const { failed, delayed } = await this.undelivered(await this.telegram.settings());
    return this.release(failed, before.errorKind === TelegramErrorKind.RateLimited ? [] : delayed);
  }

  /**
   * Jadval bo'yicha tekshiruv (har `TELEGRAM_RECOVERY_SECONDS`):
   * - guruhga yuborish ishlamay turganda (yoki token/guruh almashtirilib, holat «nomaʼlum» bo'lganda) eng uzoq
   *   urinilmagan yetmagan xabar bitta urinish bilan yuboriladi — yetib borsa holat OK, qolganlari qayta yuboriladi
   *   (`resend`) va ogohlantirish yo'qoladi. Yetmagan xabar qolmagan bo'lsa — xabarsiz tekshiruv (`checkGroup`):
   *   bot qaytarilgan yoki token tuzatilgan bo'lsa ham ogohlantirish o'zi yo'qoladi;
   * - holat OK, lekin tiklanishda bir to'plamga sig'magan yiqilgan xabarlar qolgan — navbatdagi to'plam.
   * Telegram'ga so'rov siyrak: oxirgi xatodan beri `recoveryDelayMs` o'tmaguncha va boshqa xabar yuborilayotgan
   * paytda tekshirilmaydi.
   */
  async probe(now = Date.now()): Promise<RecoveryProbeResult> {
    const settings = await this.telegram.settings();
    if (!settings.tokenSource || !settings.chatId) return 'not-configured';
    const status = await this.telegram.status();
    if (status.state === 'OK') return this.releaseNext(settings, now);
    if (status.lastFailureAt && now - Date.parse(status.lastFailureAt) < recoveryDelayMs(status, now)) return 'wait';

    const { failed, delayed, pending } = await this.undelivered(settings, now);
    if (pending.length) return 'busy';
    // Eng uzoq urinilmagani: biri qayta-qayta yiqilsa ham (masalan, o'sha xabarga xos sabab bilan) keyingi tekshiruv
    // boshqasini sinaydi — orqasidagi buyurtmalar to'xtab qolmaydi
    const next = [...failed, ...delayed].sort((a, b) => lastTried(a) - lastTried(b))[0];
    if (next) {
      // Bitta urinish: yiqilgani urinishlari tiklanmasdan qaytariladi (yana yiqilsa — keyingi tekshiruvgacha turadi),
      // kutayotgani navbatdagi oraliqni kutmay yuboriladi
      const moved = await this.each([next], (job) => (failed.includes(job) ? job.retry('failed') : job.promote()));
      if (!moved.length) return 'nothing';
      this.logger.log(`Tiklanishni tekshirish: guruhga yetmagan xabar (#${next.id}) bitta urinish bilan qayta yuborildi`);
      return 'sent';
    }
    if (status.state !== 'FAILING') return 'nothing';
    try {
      await this.telegram.checkGroup();
      return 'recovered';
    } catch (error) {
      if (error instanceof TelegramError) return 'failing';
      throw error;
    }
  }

  /** Ogohlantirish matni uchun: guruhga hali yetmagan xabarlar soni */
  async summary(settings: Pick<TelegramSettings, 'notifyNewOrder'>, now = Date.now()): Promise<UndeliveredSummary> {
    const { failed, delayed, pending, expired } = await this.undelivered(settings, now);
    const all = [...failed, ...delayed, ...pending];
    return { total: all.length, orders: all.filter(isOrderJob).length, expired: expired.length };
  }

  /** Holat OK, lekin yiqilgan xabarlar qolgan (tiklanishda bir to'plamga sig'magan) — oldingi to'plamdan `RELEASE_GAP_MS` keyin */
  private async releaseNext(settings: Pick<TelegramSettings, 'notifyNewOrder'>, now: number): Promise<RecoveryProbeResult> {
    const { failed, pending } = await this.undelivered(settings, now);
    if (!failed.length) return 'ok';
    if (now - this.releasedAt < RELEASE_GAP_MS) return 'wait';
    if (pending.length) return 'busy';
    return (await this.release(failed, [], now)) ? 'sent' : 'ok';
  }

  /**
   * Bir to'plam (`RELEASE_BATCH`) qayta navbatga: avval yiqilganlar (ular o'zi qayta urinilmaydi) — urinishlari
   * tiklanib, keyin keyingi urinishni kutayotganlar — kutmay; har birida eng eskisidan.
   */
  private async release(failed: GroupJob[], delayed: GroupJob[], now = Date.now()): Promise<number> {
    const batch = [...[...failed].sort(byAge), ...[...delayed].sort(byAge)].slice(0, RELEASE_BATCH);
    const moved = await this.each(batch, (job) => (failed.includes(job) ? job.retry('failed', RESET_ATTEMPTS) : job.promote()));
    if (!moved.length) return 0;
    this.releasedAt = now;
    const orders = moved.filter(isOrderJob).length;
    const left = failed.length - moved.filter((job) => failed.includes(job)).length;
    this.logger.log(
      `Telegram tiklandi — yuborilmay qolgan ${moved.length} ta xabar qayta yuborilmoqda (${orders} ta buyurtma)${left ? `, yana ${left} tasi keyingi tekshiruvlarda` : ''}`,
    );
    return moved.length;
  }

  /**
   * Guruhga ketadigan vazifalar holati bo'yicha. Yiqilgan va kutayotganlari — oxirgi 24 soatda yaratilganlari
   * (yiqilganlarning eskilari — `expired`). Yangi buyurtma bildirishnomasi o'chirilgan bo'lsa buyurtma xabarlari olinmaydi:
   * ishchi ularni yubormasdan tugatib yuborardi — qayta yoqilganda ham kelmasdi.
   */
  private async undelivered(
    settings: Pick<TelegramSettings, 'notifyNewOrder'>,
    now = Date.now(),
  ): Promise<{ failed: GroupJob[]; expired: GroupJob[]; delayed: GroupJob[]; pending: GroupJob[] }> {
    const wanted = (job: GroupJob) => settings.notifyNewOrder || !isOrderJob(job);
    const recent = (job: GroupJob) => job.timestamp >= now - RESEND_WINDOW_MS;
    const [failed, delayed, pending] = await Promise.all([this.groupJobs(['failed']), this.groupJobs(['delayed']), this.groupJobs(['active', 'waiting'])]);
    const stuck = failed.filter(wanted);
    return {
      failed: stuck.filter(recent),
      expired: stuck.filter((job) => !recent(job)),
      delayed: delayed.filter(wanted).filter(recent),
      pending: pending.filter(wanted),
    };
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
    if (result === 'recovered') this.logger.log('Tiklanishni tekshirish: Telegram guruhi yana ishlayapti — ogohlantirish olib tashlandi');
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
