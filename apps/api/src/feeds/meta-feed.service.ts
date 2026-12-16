import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { AppException } from '../common/errors.js';
import { type Locale, localized } from '../common/locale.js';
import { uzApostrophes } from '../common/uz-text.js';
import type { Env } from '../config/env.js';
import { plainText } from '../editor/shared-blocks.js';
import { ProductStatus } from '../generated/prisma/enums.js';
import { ogImageOf, parseVariants } from '../media/media.views.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS } from '../redis/redis.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { StorageService } from '../storage/storage.service.js';
import { TelegramNotifier } from '../telegram/telegram.queue.js';
import { buildMetaFeed, type FeedItem, feedDescription, feedPlainText, feedTitle, metaAvailability, metaContentId, saleEffectiveDate } from './meta-feed.js';

export const FEED_ERROR_KEY = 'feed:meta:error';
/** Feed holati admin panelning shu joyida (menyu › karta): feedga tushmaganlar ro'yxati va xato */
export const FEED_ADMIN_PLACE = 'Admin panel › Sozlamalar › Meta (Katalogdagi mahsulotlar)';

/** Feed yasalmagani (tuzalguncha Redis'da turadi) */
export interface FeedError {
  message: string;
  since: string;
  /** Oxirgi xatoda Meta'ga oxirgi tayyor nusxa berildi; false — nusxa yo'q (masalan, API qayta ishga tushgan), Meta 503 oldi */
  stale?: boolean;
}

/** Feed yasalmagani nimaga olib kelyapti — admin ogohlantirishi va Telegram xabari bir xil gapiradi */
export function feedFailureEffect(stale: boolean | undefined): string {
  if (stale === false) return 'Meta katalogni ololmayapti (tayyor nusxa yoʻq — feed 503 qaytarmoqda), Commerce Managerʼdagi narx va mavjudlik yangilanmaydi';
  return `Commerce Manager eski narx va mavjudlikni koʻrsatishi mumkin${stale ? ' (Metaʼga oxirgi tayyor nusxa berilmoqda)' : ''}`;
}
const FEED_NOTIFIED_KEY = 'feed:meta:notified';
const NOTIFY_EVERY_SECONDS = 3600;
const BATCH = 1_000;
/** Meta rasm talabi: kamida 500×500 */
const MIN_IMAGE_SIDE = 500;

export const FEED_EXCLUSION = {
  NO_IMAGE: 'Rasm yoʻq — Meta rasmsiz mahsulotni qabul qilmaydi',
  IMAGE_NOT_READY: 'Rasm hali siqilmoqda yoki formati mos emas (JPEG/PNG kamida 500 px kerak) — siqish tugagach feedga tushadi',
  CATEGORY_HIDDEN: 'Kategoriya yashirilgan — saytdagi roʻyxatlarda ham yoʻq',
} as const;
export type FeedExclusionCode = keyof typeof FEED_EXCLUSION;

export interface ExcludedProduct {
  id: number;
  sku: string;
  name: string;
  reasons: { code: FeedExclusionCode; message: string }[];
}

export interface BuiltFeed {
  lang: Locale;
  xml: string;
  etag: string;
  generatedAt: Date;
  /** Feeddagi mahsulotlar */
  items: number;
  /** Nashr etilgan mahsulotlar (feedga tushmaganlari bilan) */
  published: number;
  excluded: ExcludedProduct[];
  buildMs: number;
}

interface Media {
  storageKey: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  variants: unknown;
}

/**
 * Meta katalog feed (META-04, TZ 7.3): nashr etilgan va saytda ko'rinadigan mahsulotlar, saytdagi narx,
 * chegirma va mavjudlik bilan. Keshda turadi (`FEED_CACHE_SECONDS`); yasab bo'lmasa — oxirgi tayyor nusxa beriladi,
 * admin panelda ogohlantirish chiqadi va Telegram guruhiga xabar boradi (soatiga bir marta).
 */
@Injectable()
export class MetaFeedService {
  private readonly logger = new Logger('MetaFeed');
  private readonly cache = new Map<Locale, BuiltFeed>();
  private readonly building = new Map<Locale, Promise<BuiltFeed>>();
  private readonly siteUrl: string;
  readonly cacheSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
    private readonly notifier: TelegramNotifier,
    @Inject(REDIS) private readonly redis: Redis,
    config: ConfigService<Env, true>,
  ) {
    this.siteUrl = config.get('SITE_URL', { infer: true }).replace(/\/+$/, '');
    this.cacheSeconds = config.get('FEED_CACHE_SECONDS', { infer: true });
  }

  /** Feed: keshdan yoki yangidan. Yasab bo'lmasa — eski nusxa (`stale`), u ham bo'lmasa — 503 */
  async feed(lang: Locale): Promise<{ feed: BuiltFeed; stale: boolean }> {
    const cached = this.cache.get(lang);
    if (cached && Date.now() - cached.generatedAt.getTime() < this.cacheSeconds * 1000) return { feed: cached, stale: false };
    try {
      const feed = await this.buildOnce(lang);
      this.cache.set(lang, feed);
      await this.clearError();
      return { feed, stale: false };
    } catch (error) {
      await this.reportError(error as Error, Boolean(cached));
      if (cached) return { feed: cached, stale: true };
      throw new AppException(HttpStatus.SERVICE_UNAVAILABLE, 'FEED_UNAVAILABLE', 'Katalog vaqtincha tayyorlanmadi — keyinroq qayta urinib koʻring');
    }
  }

  /** Admin: feed holati va unga tushmagan mahsulotlar (sababi bilan) */
  async status(lang: Locale) {
    const { feed, stale } = await this.feed(lang);
    const query = lang === 'uz' ? '' : `?lang=${lang}`;
    return {
      /** Commerce Manager'ga shu manzil qo'yiladi (sayt domenida; nginx API'ga yo'naltiradi — OPS-01) */
      url: `${this.siteUrl}/feeds/meta.xml${query}`,
      urls: { uz: `${this.siteUrl}/feeds/meta.xml`, ru: `${this.siteUrl}/feeds/meta.xml?lang=ru` },
      contentIdRule: 'g:id = mahsulot ID si (Pixel va Conversions API content_ids bilan bir xil)',
      lang,
      published: feed.published,
      items: feed.items,
      excludedCount: feed.excluded.length,
      excluded: feed.excluded,
      generatedAt: feed.generatedAt,
      buildMs: feed.buildMs,
      /** true — yangisini yasab bo'lmadi, oxirgi tayyor nusxa berilmoqda */
      stale,
      error: await this.lastError(),
    };
  }

  async lastError(): Promise<FeedError | null> {
    try {
      const raw = await this.redis.get(FEED_ERROR_KEY);
      const error = raw ? (JSON.parse(raw) as FeedError) : null;
      // Eski versiya yozgan matn oddiy apostrof bilan boʻlishi mumkin — ʻ / ʼ bilan
      return error && { ...error, message: uzApostrophes(error.message) };
    } catch {
      return null;
    }
  }

  /** Bir vaqtda kelgan so'rovlar uchun bitta yasash */
  private buildOnce(lang: Locale): Promise<BuiltFeed> {
    const running = this.building.get(lang);
    if (running) return running;
    const promise = this.build(lang).finally(() => this.building.delete(lang));
    this.building.set(lang, promise);
    return promise;
  }

  async build(lang: Locale): Promise<BuiltFeed> {
    const started = performance.now();
    const shop = await this.settings.raw('shop');
    const shopName = typeof shop.name === 'string' && shop.name.trim() ? shop.name.trim() : 'Tarvuz market';
    const items: FeedItem[] = [];
    const excluded: ExcludedProduct[] = [];
    let published = 0;
    let cursor = 0;

    for (;;) {
      const batch = await this.prisma.product.findMany({
        where: { status: ProductStatus.PUBLISHED, id: { gt: cursor } },
        orderBy: { id: 'asc' },
        take: BATCH,
        select: {
          id: true,
          sku: true,
          slug: true,
          nameUz: true,
          nameRu: true,
          shortDescriptionUz: true,
          shortDescriptionRu: true,
          descriptionUz: true,
          descriptionRu: true,
          brand: true,
          price: true,
          salePrice: true,
          saleEndsAt: true,
          stock: true,
          isMadeToOrder: true,
          activePromotion: { select: { startsAt: true } },
          category: { select: { nameUz: true, nameRu: true, isVisible: true, parent: { select: { nameUz: true, nameRu: true, isVisible: true } } } },
          images: { orderBy: { position: 'asc' }, take: 10, select: { media: { select: { storageKey: true, mimeType: true, width: true, height: true, variants: true } } } },
        },
      });
      if (!batch.length) break;
      cursor = batch[batch.length - 1].id;

      for (const product of batch) {
        published++;
        const reasons: ExcludedProduct['reasons'] = [];
        const category = product.category;
        if (!category || !category.isVisible || (category.parent && !category.parent.isVisible)) reasons.push(reason('CATEGORY_HIDDEN'));
        const images = product.images.map((image) => this.imageUrl(image.media)).filter((url): url is string => url !== null);
        if (!product.images.length) reasons.push(reason('NO_IMAGE'));
        else if (!images.length) reasons.push(reason('IMAGE_NOT_READY'));
        if (reasons.length) {
          excluded.push({ id: product.id, sku: product.sku, name: product.nameUz, reasons });
          continue;
        }

        const name = localized(product.nameUz, product.nameRu, lang);
        const description = localized(product.descriptionUz, product.descriptionRu, lang);
        items.push({
          id: metaContentId(product.id),
          title: feedTitle(name),
          description: feedDescription(plainText(description, 10_000), localized(product.shortDescriptionUz, product.shortDescriptionRu, lang), name),
          availability: metaAvailability(product),
          price: product.price,
          salePrice: product.salePrice,
          saleEffectiveDate: product.salePrice === null ? null : saleEffectiveDate(product.activePromotion?.startsAt, product.saleEndsAt),
          link: `${this.siteUrl}/${lang}/product/${product.slug}`,
          imageLink: images[0],
          additionalImageLinks: images.slice(1, 10),
          brand: feedPlainText(product.brand, 100) || shopName,
          productType: category
            ? [category.parent && localized(category.parent.nameUz, category.parent.nameRu, lang), localized(category.nameUz, category.nameRu, lang)].filter(Boolean).join(' > ')
            : null,
        });
      }
    }

    const xml = buildMetaFeed({ title: shopName, link: this.siteUrl, description: `${shopName} — mahsulotlar katalogi` }, items);
    return {
      lang,
      xml,
      etag: `"${createHash('sha1').update(xml).digest('hex').slice(0, 20)}"`,
      generatedAt: new Date(),
      items: items.length,
      published,
      excluded,
      buildMs: Math.round(performance.now() - started),
    };
  }

  /** Meta qabul qiladigan rasm: asl JPEG/PNG (kamida 500 px) yoki OG JPEG (1200×630, siqilgach). Bo'lmasa — null */
  private imageUrl(media: Media): string | null {
    const jpegOrPng = media.mimeType === 'image/jpeg' || media.mimeType === 'image/png';
    if (jpegOrPng && (media.width ?? 0) >= MIN_IMAGE_SIDE && (media.height ?? 0) >= MIN_IMAGE_SIDE) return this.storage.publicUrl(media.storageKey);
    return ogImageOf(parseVariants(media.variants), this.storage)?.url ?? null;
  }

  /** `stale` — Meta'ga oxirgi tayyor nusxa berildi (false — nusxa yo'q, 503): ogohlantirish shunga qarab gapiradi */
  private async reportError(error: Error, stale: boolean) {
    this.logger.error(`Meta feed yasalmadi: ${error.message}`);
    try {
      const previous = await this.lastError();
      const record: FeedError = { message: error.message.slice(0, 300), since: previous?.since ?? new Date().toISOString(), stale };
      await this.redis.set(FEED_ERROR_KEY, JSON.stringify(record));
      if ((await this.redis.set(FEED_NOTIFIED_KEY, '1', 'EX', NOTIFY_EVERY_SECONDS, 'NX')) === 'OK') {
        await this.notifier.send({
          text: `⚠️ Meta katalog (feed) yangilanmayapti.\n${feedFailureEffect(stale)}.\nXato: ${error.message.slice(0, 200)}\nHolati: ${FEED_ADMIN_PLACE}`,
          purpose: 'feed xatosi',
        });
      }
    } catch (failure) {
      this.logger.warn(`Feed xatosini yozib boʻlmadi: ${(failure as Error).message}`);
    }
  }

  private async clearError() {
    try {
      await this.redis.del(FEED_ERROR_KEY, FEED_NOTIFIED_KEY);
    } catch {
      // Redis vaqtincha ishlamasa — keyingi muvaffaqiyatda tozalanadi
    }
  }
}

const reason = (code: FeedExclusionCode) => ({ code, message: FEED_EXCLUSION[code] });
