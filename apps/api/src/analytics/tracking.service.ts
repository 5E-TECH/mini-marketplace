import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { searchKey } from '../common/search.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS } from '../redis/redis.module.js';
import { PopularQueriesService } from '../search/popular-queries.service.js';
import { ProductSearchService } from '../search/product-search.service.js';
import { isBot } from './bot-filter.js';
import { LandingResolver } from './landing-resolver.service.js';
import { tashkentDay } from './period.js';
import type { ProductViewBody, SearchTrackBody, VisitBody } from './tracking.schemas.js';

/** Takror tekshiruvi kalitlari 2 kun saqlanadi (kun chegarasidan keyin ham ishonchli) */
const DEDUPE_TTL_SECONDS = 2 * 24 * 3600;

export interface TrackResult {
  counted: boolean;
  /** Nega sanalmadi: bot, shu sessiyada bugun sanalgan, UTM yo'q, mahsulot yo'q, so'rov juda qisqa */
  reason?: 'bot' | 'duplicate' | 'no_utm' | 'unknown_product' | 'too_short';
  /** Qidiruv: nechta mahsulot topildi (server hisoblaydi) */
  results?: number;
}

/**
 * Sayt brauzeridan keladigan hodisalar (BE-14). Qoida («kelishilgan»):
 * - **ko'rish** — bitta sessiyada bitta mahsulot bir Toshkent kunida bir marta;
 * - **bosish** (reklama havolasi) — UTM bilan kirish: bitta sessiyada bir kunda bir xil manba va sahifa uchun bir marta;
 * - botlar (qidiruv, Meta/Telegram havola ko'rinishi, monitoring) sanalmaydi.
 * Hodisalar alohida saqlanmaydi — kun bo'yicha yig'indi (`product_view_stats`, `visit_stats`).
 */
@Injectable()
export class TrackingService {
  private readonly logger = new Logger('Tracking');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly landing: LandingResolver,
    private readonly search: ProductSearchService,
    private readonly popular: PopularQueriesService,
  ) {}

  async productView(body: ProductViewBody, userAgent: string | null, now = new Date()): Promise<TrackResult> {
    if (isBot(userAgent)) return { counted: false, reason: 'bot' };
    const day = tashkentDay(now);
    if (!(await this.firstTime(`track:view:${day}:${body.productId}:${body.sessionId}`))) return { counted: false, reason: 'duplicate' };

    const [inserted] = await this.prisma.$transaction([
      this.prisma.$queryRaw<{ product_id: number }[]>`
        INSERT INTO product_view_stats (product_id, day, views)
        SELECT id, ${day}::date, 1 FROM products WHERE id = ${body.productId}
        ON CONFLICT (product_id, day) DO UPDATE SET views = product_view_stats.views + 1
        RETURNING product_id`,
      // Umumiy hisob — katalogdagi «Ommabop» saralash uchun (updated_at o'zgarmaydi)
      this.prisma.$executeRaw`UPDATE products SET view_count = view_count + 1 WHERE id = ${body.productId}`,
    ]);
    return inserted.length ? { counted: true } : { counted: false, reason: 'unknown_product' };
  }

  async visit(body: VisitBody, userAgent: string | null, now = new Date()): Promise<TrackResult> {
    if (isBot(userAgent)) return { counted: false, reason: 'bot' };
    const source = body.utm?.source;
    if (!source) return { counted: false, reason: 'no_utm' };
    const medium = body.utm?.medium ?? '';
    const campaign = body.utm?.campaign ?? '';
    const target = await this.landing.resolveOne(body.path);
    const day = tashkentDay(now);
    const hash = createHash('sha1').update([source, medium, campaign, target].join('|')).digest('hex').slice(0, 16);
    if (!(await this.firstTime(`track:visit:${day}:${body.sessionId}:${hash}`))) return { counted: false, reason: 'duplicate' };

    await this.prisma.$executeRaw`
      INSERT INTO visit_stats (day, utm_source, utm_medium, utm_campaign, target, visits)
      VALUES (${day}::date, ${source}, ${medium}, ${campaign}, ${target}, 1)
      ON CONFLICT (day, utm_source, utm_medium, utm_campaign, target) DO UPDATE SET visits = visit_stats.visits + 1`;
    return { counted: true };
  }

  /**
   * Saytdagi qidiruv (BE-15, «mashhur so'rovlar»): bitta sessiyada bir kunda bir xil so'rov bir marta, botlarsiz.
   * Natijalar soni serverda hisoblanadi — natija bermagan so'rov mashhurlar ro'yxatiga chiqmaydi.
   */
  async searched(body: SearchTrackBody, userAgent: string | null, now = new Date()): Promise<TrackResult> {
    if (isBot(userAgent)) return { counted: false, reason: 'bot' };
    const key = searchKey(body.query).slice(0, 100);
    if (key.replace(/ /g, '').length < 2) return { counted: false, reason: 'too_short' };
    const day = tashkentDay(now);
    const hash = createHash('sha1').update(key).digest('hex').slice(0, 16);
    if (!(await this.firstTime(`track:search:${day}:${body.lang}:${body.sessionId}:${hash}`))) return { counted: false, reason: 'duplicate' };
    const results = await this.search.count(body.query);
    await this.popular.record(body.lang, body.query, results, now);
    return { counted: true, results };
  }

  /** Shu kalit birinchi marta ko'rilyaptimi. Redis ishlamasa — sanaladi (statistika yo'qolmasin, xato bermasin) */
  private async firstTime(key: string): Promise<boolean> {
    try {
      return (await this.redis.set(key, '1', 'EX', DEDUPE_TTL_SECONDS, 'NX')) === 'OK';
    } catch (error) {
      this.logger.warn(`Takror tekshiruvi ishlamadi (Redis): ${(error as Error).message}`);
      return true;
    }
  }
}
