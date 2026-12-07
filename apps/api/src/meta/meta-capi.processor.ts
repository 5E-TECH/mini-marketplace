import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { browserEvent, fbcFromClick, purchaseEvent } from './meta-event.js';
import { MetaCapiClient } from './meta-capi.client.js';
import { MetaEventsService } from './meta-events.service.js';
import { MetaGraphError, safeMessage } from './meta-graph.http.js';
import { type BrowserJob, META_CAPI_QUEUE, META_MAX_EVENT_AGE_MS, type MetaJobData, MetaJob, type PurchaseJob } from './meta.constants.js';

/**
 * Navbatdagi hodisani Conversions API'ga yuboradi.
 * - Pixel ID yoki token kiritilmagan → yuborilmaydi (xato emas).
 * - Purchase bir buyurtmaga bir marta: yuborilgach `orders.meta_capi_sent_at` belgilanadi, qayta urinishda ham takror ketmaydi.
 * - Meta 500 / timeout / tarmoq → qayta urinish (5 marta), keyin xato ro'yxatida va adminda ogohlantirish.
 * - Token noto'g'ri → darhol adminda ogohlantirish, navbat qayta urinishda davom etadi (token tuzatilsa yetib boradi).
 * - So'rovning o'zi xato (400) → qayta urinilmaydi, xato ro'yxatida.
 * Logda telefon va token yo'q (safeMessage).
 */
@Processor(META_CAPI_QUEUE)
export class MetaCapiProcessor extends WorkerHost {
  private readonly logger = new Logger('Meta CAPI');
  private lastError = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly client: MetaCapiClient,
    private readonly events: MetaEventsService,
  ) {
    super();
  }

  async process(job: Job<MetaJobData>) {
    const config = await this.settings.metaCapi();
    if (!config) return { skipped: 'not_configured' };

    if (Date.now() - job.timestamp > META_MAX_EVENT_AGE_MS) return { skipped: 'expired' };

    let event;
    let orderId: number | null = null;
    if (job.name === MetaJob.Purchase) {
      const data = job.data as PurchaseJob;
      orderId = data.orderId;
      const order = await this.prisma.order.findUnique({ where: { id: data.orderId }, include: { items: { orderBy: { id: 'asc' } } } });
      if (!order) return { skipped: 'no_order' };
      if (order.metaCapiSentAt) return { alreadySent: true };
      event = purchaseEvent({
        orderId: order.id,
        eventId: order.metaEventId,
        createdAt: order.createdAt,
        total: order.total,
        items: order.items.map((item) => ({ productId: item.productId, quantity: item.quantity, unitPrice: item.unitPrice })),
        phone: order.customerPhone,
        name: order.customerName,
        sourceUrl: data.pageUrl ?? this.events.sitePageUrl(order.landingPath),
        visitor: {
          ip: order.clientIp,
          userAgent: order.userAgent,
          fbp: data.fbp,
          // Brauzerda `_fbc` bo'lmasa — reklama bosilgandagi fbclid'dan (Meta qoidasi bo'yicha)
          fbc: data.fbc ?? fbcFromClick(order.fbclid, order.createdAt),
        },
      });
    } else if (job.name === MetaJob.Browser) {
      const data = job.data as BrowserJob;
      event = browserEvent({
        name: data.name,
        eventId: data.eventId,
        time: data.time,
        sourceUrl: data.sourceUrl,
        visitor: { ip: data.ip, userAgent: data.userAgent, fbp: data.fbp, fbc: data.fbc },
        contentIds: data.contentIds,
        value: data.value,
        numItems: data.numItems,
      });
    } else {
      throw new UnrecoverableError(`Noma'lum vazifa: ${job.name}`);
    }

    try {
      const result = await this.client.send(config.pixelId, config.token, [event], config.testEventCode);
      if (orderId !== null) await this.prisma.order.update({ where: { id: orderId }, data: { metaCapiSentAt: new Date() } });
      // Oldin yiqilganlar bo'lsa (token tuzatildi, Meta tiklandi) — qayta yuboriladi
      if (await this.events.markSuccess()) await this.events.retryFailed();
      return { sent: true, eventsReceived: result.eventsReceived, test: Boolean(config.testEventCode) };
    } catch (error) {
      if (!(error instanceof MetaGraphError)) throw new Error(safeMessage((error as Error).message));
      if (error.kind === 'TOKEN') await this.events.markFailing('TOKEN', error.message);
      if (error.kind === 'REQUEST') {
        await this.events.markFailing('REQUEST', error.message);
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<MetaJobData> | undefined, error: Error) {
    if (!job) return;
    const label = job.name === MetaJob.Purchase ? `Purchase #${(job.data as PurchaseJob).orderId}` : (job.data as BrowserJob).name;
    const final = job.attemptsMade >= (job.opts.attempts ?? 1) || error instanceof UnrecoverableError;
    this.logger.warn(`${label} yuborilmadi (${job.attemptsMade}-urinish${final ? ', oxirgi' : ''}): ${safeMessage(error.message)}`);
    // Barcha urinishlar tugadi — adminda ogohlantirish (token xatosi darhol belgilangan)
    if (final && !(error instanceof UnrecoverableError)) {
      const kind = error instanceof MetaGraphError ? error.kind : 'TEMPORARY';
      await this.events.markFailing(kind, error.message).catch(() => undefined);
    }
  }

  @OnWorkerEvent('error')
  onError(error: Error) {
    if (error.message === this.lastError) return;
    this.lastError = error.message;
    this.logger.error(`Navbat ishchisi: ${safeMessage(error.message)}`);
  }
}
