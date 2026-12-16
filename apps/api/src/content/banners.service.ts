import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import { catalogSlugOf } from '../categories/category-link.js';
import { AppException, ErrorCode, type FieldError } from '../common/errors.js';
import { type Locale, localized } from '../common/locale.js';
import { fromTashkentTime, toTashkentInput } from '../common/time.js';
import type { Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ProductStatus } from '../generated/prisma/enums.js';
import { MediaCleanupService } from '../media/media-cleanup.service.js';
import { siteImage, thumbnailUrl } from '../media/media.views.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { BANNER_STATE_LABELS, bannerState, visibleBannerWhere } from './banner-status.js';
import type { BannerOrderBody, CreateBannerBody, UpdateBannerBody } from './banners.schemas.js';

type Tx = Prisma.TransactionClient;

const mediaSelect = { select: { id: true, storageKey: true, width: true, height: true, status: true, variants: true, mimeType: true } } as const;
const include = {
  promotion: { select: { id: true, nameUz: true, nameRu: true } },
  category: { select: { id: true, slug: true, nameUz: true, nameRu: true, isVisible: true, parent: { select: { isVisible: true } } } },
  product: { select: { id: true, slug: true, nameUz: true, nameRu: true, status: true } },
  desktopImage: mediaSelect,
  mobileImage: mediaSelect,
} satisfies Prisma.BannerInclude;
type BannerRow = Prisma.BannerGetPayload<{ include: typeof include }>;

/**
 * Jurnal uchun: faqat formadagi maydonlar. Yangi holat bog'langan yozuvlar bilan o'qiladi (`include`) — ular
 * butunligicha yozilsa jurnalda «desktopImage › storageKey», «promotion › id» kabi texnik qatorlar chiqardi.
 */
const auditView = (banner: Prisma.BannerGetPayload<object>) => ({
  titleUz: banner.titleUz,
  titleRu: banner.titleRu,
  buttonTextUz: banner.buttonTextUz,
  buttonTextRu: banner.buttonTextRu,
  targetType: banner.targetType,
  promotionId: banner.promotionId,
  categoryId: banner.categoryId,
  productId: banner.productId,
  url: banner.url,
  desktopImageId: banner.desktopImageId,
  mobileImageId: banner.mobileImageId,
  backgroundColor: banner.backgroundColor,
  isActive: banner.isActive,
  startsAt: banner.startsAt,
  endsAt: banner.endsAt,
});

/** Tavsiya etilgan o'lchamlar (dizayn) */
const SIZES = { desktop: { width: 1440, height: 560 }, mobile: { width: 750, height: 560 } };
const TARGET_FIELD = { PROMOTION: 'promotionId', CATEGORY: 'categoryId', PRODUCT: 'productId', URL: 'url' } as const;

const notFound = () => new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Banner topilmadi');
const invalid = (fields: FieldError[]) => new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, 'Maʼlumotlar notoʻgʻri toʻldirilgan', fields);
const toDate = (value: string | null | undefined) => (value ? fromTashkentTime(value) : null);

/** Banner bosilganda saytdagi yo'l (til prefiksisiz: sayt `/uz` yoki `/ru` qo'shadi) */
function bannerPath(banner: BannerRow): string | null {
  switch (banner.targetType) {
    case 'PROMOTION':
      return banner.promotion ? `/promotions?promotion=${banner.promotion.id}` : null;
    case 'CATEGORY':
      return banner.category ? `/catalog/${banner.category.slug}` : null;
    case 'PRODUCT':
      return banner.product?.status === ProductStatus.PUBLISHED ? `/product/${banner.product.slug}` : null;
    case 'URL':
      return banner.url;
  }
}

/** Kategoriya saytda ko'rinadi: o'zi va (bola bo'lsa) otasi ham (category-visibility.ts) — aks holda sahifasi 404 */
const categoryShown = (category: { isVisible: boolean; parent: { isVisible: boolean } | null }) => category.isVisible && (category.parent?.isVisible ?? true);

/** «Boshqa havola» bannerlaridagi `/catalog/<havola>`: havola (eski havola ham, 301) → kategoriya saytda ko'rinadimi */
type CatalogLinks = ReadonlyMap<string, boolean>;

/**
 * Banner olib boradigan kategoriya saytda yo'q (a3-rv-R2): «Kategoriya» — o'chirilgan yoki yashirin (otasi bilan ham),
 * «Boshqa havola» `/catalog/<havola>` — bunday kategoriya yo'q yoki yashirin. Bunday banner saytda chiqmaydi (xaridor
 * 404 ga tushmasin), adminda ogohlantirish bilan; kategoriya qayta ko'rsatilsa — banner o'zi qaytadi.
 */
function deadCategoryTarget(banner: BannerRow, links: CatalogLinks, siteUrl: string): 'HIDDEN' | 'MISSING' | null {
  if (banner.targetType === 'CATEGORY') return !banner.category ? 'MISSING' : categoryShown(banner.category) ? null : 'HIDDEN';
  const slug = banner.targetType === 'URL' ? catalogSlugOf(banner.url, siteUrl) : null;
  if (slug === null) return null;
  const shown = links.get(slug);
  return shown === undefined ? 'MISSING' : shown ? null : 'HIDDEN';
}

/** Bosh sahifa slayderi bannerlari */
@Injectable()
export class BannersService {
  private readonly logger = new Logger('Bannerlar');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly mediaCleanup: MediaCleanupService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Saytning to'liq manzili — «Boshqa havola» bannerida shu domen bilan yozilgan kategoriya havolasi ham tanilsin */
  private get siteUrl() {
    return this.config.get('SITE_URL', { infer: true });
  }

  async list(now = new Date()) {
    const banners = await this.prisma.banner.findMany({ include, orderBy: [{ position: 'asc' }, { id: 'asc' }] });
    const links = await this.catalogLinks(banners);
    return { items: banners.map((banner) => this.adminView(banner, links, now)) };
  }

  async get(id: number) {
    const banner = await this.prisma.banner.findUnique({ where: { id }, include });
    if (!banner) throw notFound();
    return this.adminView(banner, await this.catalogLinks([banner]));
  }

  async create(body: CreateBannerBody) {
    const created = await this.prisma.$transaction(async (tx) => {
      const data = await this.validated(tx, body);
      const last = await tx.banner.aggregate({ _max: { position: true } });
      const banner = await tx.banner.create({ data: { ...data, position: (last._max.position ?? -1) + 1 } as Prisma.BannerUncheckedCreateInput, include });
      await this.audit.record({ action: 'banner.create', section: 'banner', entityId: banner.id, entityLabel: banner.titleUz }, tx);
      return banner;
    });
    return this.adminView(created, await this.catalogLinks([created]));
  }

  async update(id: number, body: UpdateBannerBody) {
    let replacedImages: number[] = [];
    const updated = await this.prisma.$transaction(async (tx) => {
      const before = await tx.banner.findUnique({ where: { id } });
      if (!before) throw notFound();
      const merged: CreateBannerBody = {
        titleUz: body.titleUz ?? before.titleUz,
        titleRu: body.titleRu === undefined ? before.titleRu : body.titleRu,
        buttonTextUz: body.buttonTextUz === undefined ? before.buttonTextUz : body.buttonTextUz,
        buttonTextRu: body.buttonTextRu === undefined ? before.buttonTextRu : body.buttonTextRu,
        targetType: body.targetType ?? before.targetType,
        promotionId: body.promotionId === undefined ? before.promotionId : body.promotionId,
        categoryId: body.categoryId === undefined ? before.categoryId : body.categoryId,
        productId: body.productId === undefined ? before.productId : body.productId,
        url: body.url === undefined ? before.url : body.url,
        desktopImageId: body.desktopImageId ?? before.desktopImageId,
        mobileImageId: body.mobileImageId === undefined ? before.mobileImageId : body.mobileImageId,
        backgroundColor: body.backgroundColor === undefined ? before.backgroundColor : body.backgroundColor,
        isActive: body.isActive ?? before.isActive,
        startsAt: body.startsAt === undefined ? (before.startsAt ? toTashkentInput(before.startsAt) : null) : body.startsAt,
        endsAt: body.endsAt === undefined ? (before.endsAt ? toTashkentInput(before.endsAt) : null) : body.endsAt,
      };
      const data = await this.validated(tx, merged);
      // Muddat o'zgarmagan bo'lsa — aniq soniyalari saqlanadi (forma daqiqagacha ko'rsatadi)
      if (body.startsAt === undefined) data.startsAt = before.startsAt;
      if (body.endsAt === undefined) data.endsAt = before.endsAt;
      const after = await tx.banner.update({ where: { id }, data, include });
      replacedImages = [before.desktopImageId, before.mobileImageId].filter((media): media is number => media !== null && media !== after.desktopImageId && media !== after.mobileImageId);
      await this.audit.recordChange({ action: 'banner.update', section: 'banner', entityId: id, entityLabel: after.titleUz, before: auditView(before), after: auditView(after) }, tx);
      return after;
    });
    await this.cleanupImages(replacedImages);
    return this.adminView(updated, await this.catalogLinks([updated]));
  }

  async remove(id: number) {
    const removed = await this.prisma.$transaction(async (tx) => {
      const banner = await tx.banner.findUnique({ where: { id } });
      if (!banner) throw notFound();
      await tx.banner.delete({ where: { id } });
      await this.audit.record({ action: 'banner.delete', section: 'banner', entityId: id, entityLabel: banner.titleUz }, tx);
      return banner;
    });
    await this.cleanupImages([removed.desktopImageId, removed.mobileImageId].filter((media): media is number => media !== null));
  }

  /** Slayder tartibi: hamma bannerlar yangi tartibda (sudrab o'zgartirish) */
  async reorder(body: BannerOrderBody) {
    await this.prisma.$transaction(async (tx) => {
      const existing = (await tx.banner.findMany({ select: { id: true } })).map((banner) => banner.id).sort((a, b) => a - b);
      const sent = [...new Set(body.ids)].sort((a, b) => a - b);
      if (sent.length !== body.ids.length || sent.join() !== existing.join()) {
        throw invalid([{ field: 'ids', message: `Hamma bannerlar bir martadan boʻlishi kerak (${existing.length} ta)` }]);
      }
      for (const [position, id] of body.ids.entries()) await tx.banner.update({ where: { id }, data: { position } });
      await this.audit.record({ action: 'banner.reorder', section: 'banner', changes: { order: body.ids } }, tx);
    });
    return this.list();
  }

  /**
   * Sayt: hozir ko'rinadiganlari, tartib bo'yicha (muddati ustma-ust bo'lsa — hammasi). Yashirin yoki yo'q
   * kategoriyaga olib boradigani (ikkala turda ham) chiqmaydi — bosilsa 404 bo'lardi (a3-rv-R2)
   */
  async visible(locale: Locale, now = new Date()) {
    const found = await this.prisma.banner.findMany({ where: visibleBannerWhere(now), include, orderBy: [{ position: 'asc' }, { id: 'asc' }] });
    const links = await this.catalogLinks(found);
    const banners = found.filter((banner) => deadCategoryTarget(banner, links, this.siteUrl) === null);
    return banners.map((banner) => {
      const title = localized(banner.titleUz, banner.titleRu, locale);
      return {
        id: banner.id,
        title,
        buttonText: banner.buttonTextUz === null ? null : localized(banner.buttonTextUz, banner.buttonTextRu, locale),
        backgroundColor: banner.backgroundColor,
        /** Til prefiksisiz yo'l yoki https:// havola; null — bosilmaydi */
        path: bannerPath(banner),
        image: {
          desktop: { ...siteImage(banner.desktopImage, this.storage), alt: title },
          mobile: banner.mobileImage ? { ...siteImage(banner.mobileImage, this.storage), alt: title } : null,
        },
        endsAt: banner.endsAt,
      };
    });
  }

  private async validated(tx: Tx, body: CreateBannerBody) {
    const errors: FieldError[] = [];
    const field = TARGET_FIELD[body.targetType];
    const target = { promotionId: null as number | null, categoryId: null as number | null, productId: null as number | null, url: null as string | null };

    if (body.targetType === 'URL') {
      if (!body.url) errors.push({ field: 'url', message: 'Havolani kiriting' });
      else target.url = body.url;
    } else {
      const targetId = body[field as 'promotionId' | 'categoryId' | 'productId'];
      if (!targetId) {
        errors.push({ field, message: 'Qayerga olib borishini tanlang' });
      } else {
        const where = { where: { id: targetId }, select: { id: true } };
        const found =
          body.targetType === 'PROMOTION' ? await tx.promotion.findUnique(where) : body.targetType === 'CATEGORY' ? await tx.category.findUnique(where) : await tx.product.findUnique(where);
        if (!found) errors.push({ field, message: 'Topilmadi' });
        else target[field as 'promotionId' | 'categoryId' | 'productId'] = targetId;
      }
    }

    const images = [
      ['desktopImageId', body.desktopImageId],
      ['mobileImageId', body.mobileImageId],
    ] as const;
    for (const [name, mediaId] of images) {
      if (!mediaId) continue;
      const media = await tx.media.findUnique({ where: { id: mediaId }, select: { mimeType: true } });
      if (!media) errors.push({ field: name, message: 'Rasm topilmadi' });
      else if (!media.mimeType.startsWith('image/')) errors.push({ field: name, message: 'Bu rasm emas' });
    }

    const startsAt = toDate(body.startsAt);
    const endsAt = toDate(body.endsAt);
    if (startsAt && endsAt && endsAt <= startsAt) errors.push({ field: 'endsAt', message: 'Tugash vaqti boshlanishdan keyin boʻlishi kerak' });
    if (errors.length) throw invalid(errors);

    return {
      titleUz: body.titleUz,
      titleRu: body.titleRu ?? null,
      buttonTextUz: body.buttonTextUz ?? null,
      buttonTextRu: body.buttonTextRu ?? null,
      targetType: body.targetType,
      ...target,
      desktopImageId: body.desktopImageId,
      mobileImageId: body.mobileImageId ?? null,
      backgroundColor: body.backgroundColor?.toUpperCase() ?? null,
      isActive: body.isActive ?? true,
      startsAt,
      endsAt,
    };
  }

  /** «Boshqa havola» bannerlaridagi kategoriya havolalari: bor-yo'qligi va saytda ko'rinishi (bitta so'rov) */
  private async catalogLinks(banners: BannerRow[]): Promise<CatalogLinks> {
    const slugs = [...new Set(banners.map((banner) => (banner.targetType === 'URL' ? catalogSlugOf(banner.url, this.siteUrl) : null)).filter((slug) => slug !== null))];
    if (slugs.length === 0) return new Map();
    const categories = await this.prisma.category.findMany({
      where: { OR: [{ slug: { in: slugs } }, { slugRedirects: { some: { slug: { in: slugs } } } }] },
      select: { slug: true, isVisible: true, parent: { select: { isVisible: true } }, slugRedirects: { select: { slug: true } } },
    });
    return new Map(categories.flatMap((category) => [category.slug, ...category.slugRedirects.map((redirect) => redirect.slug)].map((slug) => [slug, categoryShown(category)] as const)));
  }

  private adminView(banner: BannerRow, links: CatalogLinks, now = new Date()) {
    const state = bannerState(banner, now);
    const image = (media: BannerRow['desktopImage'] | null) =>
      media && { mediaId: media.id, url: this.storage.publicUrl(media.storageKey), thumbnailUrl: thumbnailUrl(media, this.storage), width: media.width, height: media.height, status: media.status };
    const targetName =
      banner.targetType === 'PROMOTION' ? banner.promotion?.nameUz : banner.targetType === 'CATEGORY' ? banner.category?.nameUz : banner.targetType === 'PRODUCT' ? banner.product?.nameUz : banner.url;
    const warnings: { code: string; message: string }[] = [];
    if (banner.desktopImage.width !== null && (banner.desktopImage.width < SIZES.desktop.width || (banner.desktopImage.height ?? 0) < SIZES.desktop.height)) {
      warnings.push({ code: 'DESKTOP_IMAGE_SMALL', message: `Desktop rasm ${SIZES.desktop.width}×${SIZES.desktop.height} dan kichik — katta ekranda xira koʻrinishi mumkin` });
    }
    if (!banner.mobileImage) warnings.push({ code: 'NO_MOBILE_IMAGE', message: 'Mobil rasm yoʻq — telefonda desktop rasm kesilib koʻrinadi' });
    if (!banner.titleRu) warnings.push({ code: 'RU_MISSING', message: 'Ruscha sarlavha yoʻq — rus tilidagi saytda oʻzbekcha chiqadi' });
    if (!bannerPath(banner)) warnings.push({ code: 'TARGET_MISSING', message: 'Banner hech qayerga olib bormaydi (manzil oʻchirilgan yoki saytda yoʻq)' });

    // a3-rv-R2: yashirin yoki yo'q kategoriyaga olib boradigan banner saytda chiqmaydi — ikkala turda ham ko'rsatiladi
    const dead = deadCategoryTarget(banner, links, this.siteUrl);
    if (dead === 'HIDDEN') warnings.push({ code: 'TARGET_HIDDEN', message: 'Kategoriya saytda yashirin — banner saytda chiqmaydi. Kategoriya koʻrsatilsa, banner qaytadi' });
    if (dead === 'MISSING' && banner.targetType === 'URL') warnings.push({ code: 'TARGET_MISSING', message: 'Havoladagi kategoriya topilmadi — banner saytda chiqmaydi' });
    return {
      id: banner.id,
      titleUz: banner.titleUz,
      titleRu: banner.titleRu,
      buttonTextUz: banner.buttonTextUz,
      buttonTextRu: banner.buttonTextRu,
      targetType: banner.targetType,
      promotionId: banner.promotionId,
      categoryId: banner.categoryId,
      productId: banner.productId,
      url: banner.url,
      target: { type: banner.targetType, name: targetName ?? null, path: bannerPath(banner) },
      desktopImage: image(banner.desktopImage)!,
      mobileImage: image(banner.mobileImage),
      backgroundColor: banner.backgroundColor,
      position: banner.position,
      isActive: banner.isActive,
      startsAt: banner.startsAt,
      endsAt: banner.endsAt,
      /** Formaga: Toshkent vaqti */
      startsAtLocal: banner.startsAt ? toTashkentInput(banner.startsAt) : null,
      endsAtLocal: banner.endsAt ? toTashkentInput(banner.endsAt) : null,
      state,
      stateLabel: BANNER_STATE_LABELS[state],
      warnings,
      updatedAt: banner.updatedAt,
    };
  }

  private async cleanupImages(mediaIds: number[]) {
    if (!mediaIds.length) return;
    await this.mediaCleanup.deleteIfUnused(mediaIds).catch((error: Error) => this.logger.warn(`Banner rasmlari tozalanmadi (kunlik tozalash qayta koʻradi): ${error.message}`));
  }
}
