import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { uzApostrophes } from '../common/uz-text.js';
import type { Env } from '../config/env.js';
import { REDIS } from '../redis/redis.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { cleanBrowserId } from './meta-event.js';
import { type MetaErrorKind, safeMessage } from './meta-graph.http.js';
import {
  type BrowserJob,
  META_CAPI_QUEUE,
  META_CAPI_STATUS_KEY,
  META_MAX_EVENT_AGE_MS,
  type MetaCapiStatus,
  type MetaJobData,
  metaJobOptions,
  MetaJob,
  type PurchaseJob,
} from './meta.constants.js';

const OK_STATUS: MetaCapiStatus = { state: 'OK', kind: null, message: null, since: null, lastSuccessAt: null };
const FAILED_LIST_LIMIT = 50;
const RETRY_LIMIT = 500;

export interface PurchaseVisitor {
  fbp?: unknown;
  fbc?: unknown;
  pageUrl?: unknown;
}

/**
 * Meta Conversions API (META-03): hodisalar navbatga qo'yiladi, ishchi (meta-capi.processor.ts) SDK orqali yuboradi.
 * Navbat Redis'da — server qayta ishga tushsa ham hodisa yo'qolmaydi; Meta ishlamasa buyurtma to'xtamaydi.
 */
@Injectable()
export class MetaEventsService {
  private readonly logger = new Logger('Meta CAPI');
  private readonly retryDelay: number;
  private readonly siteOrigin: string;

  constructor(
    @InjectQueue(META_CAPI_QUEUE) private readonly queue: Queue<MetaJobData>,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly settings: SettingsService,
    config: ConfigService<Env, true>,
  ) {
    this.retryDelay = config.get('META_RETRY_DELAY_MS', { infer: true });
    this.siteOrigin = new URL(config.get('SITE_URL', { infer: true })).origin;
  }

  /** Pixel ID va token kiritilganmi (Sozlamalar › Meta) */
  configured() {
    return this.settings.metaCapi().then((config) => config !== null);
  }

  /** Saytning o'z sahifasimi (boshqa saytdan kelgan manzil hodisaga yozilmaydi) */
  isSiteUrl(value: unknown): value is string {
    if (typeof value !== 'string' || value.length > 2_000) return false;
    try {
      const url = new URL(value);
      return url.origin === this.siteOrigin;
    } catch {
      return false;
    }
  }

  sitePageUrl(path: string | null | undefined): string {
    return path?.startsWith('/') ? `${this.siteOrigin}${path}` : `${this.siteOrigin}/`;
  }

  /**
   * Yangi buyurtma → Purchase. Bir buyurtmaga bitta vazifa (jobId — buyurtmaning event_id si, UUID: baza qayta
   * yaratilib raqamlar takrorlansa ham to'qnashmaydi), yuborilgani bazada belgilanadi — takror ketmaydi
   */
  async purchase(order: { id: number; metaEventId: string }, visitor: PurchaseVisitor = {}) {
    const data: PurchaseJob = { orderId: order.id };
    const fbp = cleanBrowserId(visitor.fbp);
    const fbc = cleanBrowserId(visitor.fbc);
    if (fbp) data.fbp = fbp;
    if (fbc) data.fbc = fbc;
    if (this.isSiteUrl(visitor.pageUrl)) data.pageUrl = visitor.pageUrl;
    await this.queue.add(MetaJob.Purchase, data, metaJobOptions(`purchase-${order.metaEventId}`, this.retryDelay));
  }

  /** Brauzer hodisasi (Pixel bilan bir xil event_id) — bloklovchi yoki iOS Pixel'ni to'xtatsa ham server orqali yetadi */
  async browser(data: BrowserJob) {
    await this.queue.add(MetaJob.Browser, data, metaJobOptions(`event-${data.name}-${data.eventId}`, this.retryDelay));
  }

  // ───────────── Holat (admin ogohlantirishi) ─────────────

  async status(): Promise<MetaCapiStatus> {
    try {
      const raw = await this.redis.get(META_CAPI_STATUS_KEY);
      const status: MetaCapiStatus = raw ? { ...OK_STATUS, ...(JSON.parse(raw) as Partial<MetaCapiStatus>) } : OK_STATUS;
      // Eski versiya yozgan xato («Meta'ga ulanib bo'lmadi») — ʻ / ʼ bilan
      return { ...status, message: status.message && uzApostrophes(status.message) };
    } catch {
      return OK_STATUS;
    }
  }

  /** Muvaffaqiyatli yuborildi. Oldin xato holatida bo'lsa — true (yiqilganlarni qayta yuborish vaqti) */
  async markSuccess(): Promise<boolean> {
    const previous = await this.status();
    const next: MetaCapiStatus = { ...OK_STATUS, lastSuccessAt: new Date().toISOString() };
    await this.redis.set(META_CAPI_STATUS_KEY, JSON.stringify(next));
    return previous.state === 'FAILING';
  }

  async markFailing(kind: MetaErrorKind, message: string) {
    const previous = await this.status();
    const next: MetaCapiStatus = {
      ...previous,
      state: 'FAILING',
      kind,
      message: safeMessage(message),
      since: previous.state === 'FAILING' && previous.since ? previous.since : new Date().toISOString(),
    };
    await this.redis.set(META_CAPI_STATUS_KEY, JSON.stringify(next));
  }

  // ───────────── Admin ─────────────

  /** Sozlamalar › Meta: ulanish, holat, navbat va xato ro'yxati */
  async overview() {
    const [config, status, counts, failed] = await Promise.all([
      this.settings.metaCapi(),
      this.status(),
      this.queue.getJobCounts('waiting', 'delayed', 'active', 'failed'),
      this.queue.getJobs(['failed'], 0, FAILED_LIST_LIMIT - 1),
    ]);
    return {
      configured: config !== null,
      testEventCode: config?.testEventCode ?? null,
      status,
      queue: { waiting: counts.waiting ?? 0, delayed: counts.delayed ?? 0, active: counts.active ?? 0, failed: counts.failed ?? 0 },
      failed: failed.filter(Boolean).map((job) => failedView(job)),
    };
  }

  /** Yiqilgan hodisalarni qayta yuborish (token tuzatilgach yoki Meta tiklangach). 7 kundan eskisi — Meta qabul qilmaydi */
  async retryFailed(): Promise<{ retried: number; expired: number }> {
    const jobs = (await this.queue.getJobs(['failed'], 0, RETRY_LIMIT - 1)).filter(Boolean);
    const cutoff = Date.now() - META_MAX_EVENT_AGE_MS;
    let retried = 0;
    let expired = 0;
    for (const job of jobs) {
      if (job.timestamp < cutoff) {
        expired += 1;
        continue;
      }
      await job.retry('failed', { resetAttemptsMade: true, resetAttemptsStarted: true });
      retried += 1;
    }
    if (retried) this.logger.log(`Yuborilmay qolgan ${retried} ta hodisa qayta navbatga qoʻyildi`);
    return { retried, expired };
  }
}

function failedView(job: Job<MetaJobData>) {
  const data = job.data;
  return {
    id: job.id ?? null,
    event: job.name === MetaJob.Purchase ? 'Purchase' : (data as BrowserJob).name,
    orderId: 'orderId' in data ? data.orderId : null,
    attempts: job.attemptsMade,
    createdAt: new Date(job.timestamp).toISOString(),
    failedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
    error: job.failedReason ? uzApostrophes(safeMessage(job.failedReason)) : null,
  };
}
