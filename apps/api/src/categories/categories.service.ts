import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { type Locale, localized } from '../common/locale.js';
import { slugify } from '../common/slug.js';
import type { Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ProductStatus } from '../generated/prisma/enums.js';
import { BANNER_STATE_LABELS, type BannerState, bannerState } from '../content/banner-status.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PromotionEngine } from '../promotions/promotion-engine.js';
import { StorageService } from '../storage/storage.service.js';
import type { CreateCategoryBody, ReorderBody, UpdateCategoryBody } from './category.schemas.js';
import { linksToCategory } from './category-link.js';
import { buildMenuTree } from './category-tree.js';

type Tx = Prisma.TransactionClient;

export const CategoryErrorCode = {
  SlugTaken: 'SLUG_TAKEN',
  HasChildren: 'CATEGORY_HAS_CHILDREN',
  NotEmpty: 'CATEGORY_NOT_EMPTY',
  HasBanners: 'CATEGORY_HAS_BANNERS',
  InvalidParent: 'INVALID_PARENT',
} as const;

const validation = (field: string, message: string) =>
  new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, 'Maʼlumotlar notoʻgʻri toʻldirilgan', [{ field, message }]);
const notFound = () => new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Kategoriya topilmadi');

/** Qidiruv so'zlari va SEO matnlari (saytda: qidiruv va <title>/<meta description>) */
const TEXTS = ['searchKeywords', 'seoTitleUz', 'seoTitleRu', 'seoDescriptionUz', 'seoDescriptionRu'] as const;

const AUDITED = ['nameUz', 'nameRu', 'slug', 'parentId', 'iconId', 'isVisible', 'showOnHome', ...TEXTS] as const;

/** Bosh sahifa banneri shu kategoriyaga olib boradi (o'chirishdan oldin admin ko'radi, API o'chirishni to'xtatadi) */
export interface CategoryBanner {
  id: number;
  title: string;
  /** CATEGORY — «Qayerga olib boradi: Kategoriya»; URL — «Boshqa havola» shu kategoriya sahifasiga (/catalog/…) */
  targetType: 'CATEGORY' | 'URL';
  url: string | null;
  state: BannerState;
  stateLabel: string;
}

const bannerSelect = { id: true, titleUz: true, targetType: true, categoryId: true, url: true, isActive: true, startsAt: true, endsAt: true } as const;
type BannerLink = Prisma.BannerGetPayload<{ select: typeof bannerSelect }>;

/**
 * Kategoriyaga olib boradigan bannerlar: «Kategoriya» turidagi (o'chirilsa havolasi yo'qoladi — banner bosilmaydi)
 * va «Boshqa havola» bilan kategoriya sahifasiga (o'chirilsa 404). Yangi va eski havolalari (301) bo'yicha.
 */
function bannersOf(banners: BannerLink[], category: { id: number; slug: string; oldSlugs: string[] }, siteUrl: string, now = new Date()): CategoryBanner[] {
  const slugs = [category.slug, ...category.oldSlugs];
  return banners
    .filter((banner) =>
      banner.targetType === 'CATEGORY' ? banner.categoryId === category.id : banner.targetType === 'URL' && linksToCategory(banner.url, slugs, siteUrl),
    )
    .map((banner) => {
      const state = bannerState(banner, now);
      return { id: banner.id, title: banner.titleUz, targetType: banner.targetType as 'CATEGORY' | 'URL', url: banner.url, state, stateLabel: BANNER_STATE_LABELS[state] };
    });
}

/** Kategoriyaga olib borishi mumkin bo'lgan bannerlar (bosh sahifa slayderi — bir necha o'nta) */
const linkingBanners = (client: Tx | PrismaService) =>
  client.banner.findMany({
    where: { OR: [{ targetType: 'CATEGORY', categoryId: { not: null } }, { targetType: 'URL', url: { contains: '/catalog/' } }] },
    select: bannerSelect,
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
  });

export interface AdminCategoryNode {
  id: number;
  parentId: number | null;
  slug: string;
  nameUz: string;
  nameRu: string | null;
  position: number;
  isVisible: boolean;
  showOnHome: boolean;
  /** Saytda ko'rinmaydi: qidiruvda nomdek ishlaydi */
  searchKeywords: string | null;
  seoTitleUz: string | null;
  seoTitleRu: string | null;
  seoDescriptionUz: string | null;
  seoDescriptionRu: string | null;
  icon: { id: number; url: string } | null;
  oldSlugs: string[];
  productCount: number;
  publishedCount: number;
  /** Shu kategoriyaga olib boradigan bannerlar — bor bo'lsa o'chirib bo'lmaydi (409 `CATEGORY_HAS_BANNERS`) */
  banners: CategoryBanner[];
  children: AdminCategoryNode[];
}

interface Counts {
  all: Map<number, number>;
  published: Map<number, number>;
}

/**
 * 2 darajali kategoriyalar: admin (CRUD, tartib, o'chirishda mahsulotlarni ko'chirish) va sayt daraxti.
 * Chuqurlik bazada ham trigger bilan himoyalangan (BE-02); bu yerda — tushunarli xabarlar.
 */
@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly engine: PromotionEngine,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Saytning to'liq manzili — «Boshqa havola» bannerida shu domen bilan yozilgan kategoriya havolasi ham tanilsin */
  private get siteUrl() {
    return this.config.get('SITE_URL', { infer: true });
  }

  // ───────────── Admin ─────────────

  /** Daraxt: har bir kategoriyada mahsulotlar soni (ota — bolalari bilan), hammasi va nashr etilgani. */
  async adminTree() {
    const [categories, counts, banners] = await Promise.all([
      this.prisma.category.findMany({
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        include: { icon: { select: { id: true, storageKey: true } }, slugRedirects: { select: { slug: true } } },
      }),
      this.productCounts(),
      linkingBanners(this.prisma),
    ]);
    const now = new Date();
    type Row = (typeof categories)[number];
    const node = (category: Row, children: Row[] = []): AdminCategoryNode => {
      const childNodes = children.map((child) => node(child));
      const own = { all: counts.all.get(category.id) ?? 0, published: counts.published.get(category.id) ?? 0 };
      return {
        id: category.id,
        parentId: category.parentId,
        slug: category.slug,
        nameUz: category.nameUz,
        nameRu: category.nameRu,
        position: category.position,
        isVisible: category.isVisible,
        showOnHome: category.showOnHome,
        searchKeywords: category.searchKeywords,
        seoTitleUz: category.seoTitleUz,
        seoTitleRu: category.seoTitleRu,
        seoDescriptionUz: category.seoDescriptionUz,
        seoDescriptionRu: category.seoDescriptionRu,
        icon: category.icon && { id: category.icon.id, url: this.storage.publicUrl(category.icon.storageKey) },
        oldSlugs: category.slugRedirects.map((redirect) => redirect.slug),
        banners: bannersOf(banners, { id: category.id, slug: category.slug, oldSlugs: category.slugRedirects.map((redirect) => redirect.slug) }, this.siteUrl, now),
        /** O'zi va bolalaridagi mahsulotlar (hamma holatda) */
        productCount: own.all + childNodes.reduce((sum, child) => sum + child.productCount, 0),
        /** Saytda ko'rinadiganlar */
        publishedCount: own.published + childNodes.reduce((sum, child) => sum + child.publishedCount, 0),
        children: childNodes,
      };
    };
    const roots = categories.filter((category) => category.parentId === null);
    return {
      items: roots.map((root) => node(root, categories.filter((category) => category.parentId === root.id))),
      totals: { parents: roots.length, children: categories.length - roots.length },
    };
  }

  async create(body: CreateCategoryBody) {
    return this.prisma.$transaction(async (tx) => {
      const parentId = body.parentId ?? null;
      if (parentId !== null) await this.assertParent(tx, parentId);
      if (body.iconId) await this.assertMedia(tx, body.iconId);
      const slug = await this.allocateSlug(tx, body.slug ?? body.nameUz, undefined, body.slug !== undefined);

      const category = await tx.category.create({
        data: {
          nameUz: body.nameUz,
          nameRu: body.nameRu ?? null,
          slug,
          parentId,
          iconId: body.iconId ?? null,
          isVisible: body.isVisible ?? true,
          showOnHome: body.showOnHome ?? true,
          searchKeywords: body.searchKeywords ?? null,
          seoTitleUz: body.seoTitleUz ?? null,
          seoTitleRu: body.seoTitleRu ?? null,
          seoDescriptionUz: body.seoDescriptionUz ?? null,
          seoDescriptionRu: body.seoDescriptionRu ?? null,
          position: await this.nextPosition(tx, parentId),
        },
      });
      await this.audit.recordChange(
        { action: 'category.create', section: 'category', entityId: category.id, entityLabel: category.nameUz, before: {}, after: category, only: AUDITED },
        tx,
      );
      return category;
    });
  }

  async update(id: number, body: UpdateCategoryBody) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const before = await tx.category.findUnique({ where: { id }, include: { _count: { select: { children: true } } } });
      if (!before) throw notFound();

      const data: Prisma.CategoryUncheckedUpdateInput = {};
      if (body.nameUz !== undefined) data.nameUz = body.nameUz;
      if (body.nameRu !== undefined) data.nameRu = body.nameRu;
      if (body.isVisible !== undefined) data.isVisible = body.isVisible;
      if (body.showOnHome !== undefined) data.showOnHome = body.showOnHome;
      for (const key of TEXTS) if (body[key] !== undefined) data[key] = body[key];
      if (body.iconId !== undefined) {
        if (body.iconId !== null) await this.assertMedia(tx, body.iconId);
        data.iconId = body.iconId;
      }

      // Boshqa otaga ko'chirish: oxiriga qo'yiladi
      if (body.parentId !== undefined && body.parentId !== before.parentId) {
        if (body.parentId !== null) {
          if (body.parentId === id) throw validation('parentId', 'Kategoriya oʻziga ota boʻla olmaydi');
          if (before._count.children > 0) {
            throw new AppException(
              HttpStatus.BAD_REQUEST,
              CategoryErrorCode.HasChildren,
              'Ichida kategoriyasi bor kategoriyani boshqasiga bola qilib boʻlmaydi (faqat 2 daraja)',
              [{ field: 'parentId', message: 'Faqat 2 daraja: avval ichidagi kategoriyalarni koʻchiring' }],
            );
          }
          await this.assertParent(tx, body.parentId);
        }
        data.parentId = body.parentId;
        data.position = await this.nextPosition(tx, body.parentId);
      }

      // Havola faqat aniq o'zgartirilganda; eskisi 301 bilan yangisiga olib boradi
      if (body.slug !== undefined && body.slug !== before.slug) {
        data.slug = await this.allocateSlug(tx, body.slug, id, true);
        await tx.categorySlugRedirect.deleteMany({ where: { slug: data.slug as string, categoryId: id } });
        await tx.categorySlugRedirect.upsert({ where: { slug: before.slug }, create: { slug: before.slug, categoryId: id }, update: {} });
      }

      const after = await tx.category.update({ where: { id }, data });
      await this.audit.recordChange(
        { action: 'category.update', section: 'category', entityId: id, entityLabel: after.nameUz, before, after, only: AUDITED },
        tx,
      );
      return { after, parentChanged: after.parentId !== before.parentId };
    });
    // Ota kategoriyaga e'lon qilingan aksiyalar ko'chirilgan bolaga endi tegishi (yoki tegmasligi) mumkin
    if (updated.parentChanged) await this.engine.recalculate();
    return updated.after;
  }

  /** Sudrab tartiblash: bitta ota ichidagi hamma kategoriyalar yangi tartibda. */
  async reorder({ parentId, ids }: ReorderBody) {
    return this.prisma.$transaction(async (tx) => {
      const siblings = await tx.category.findMany({
        where: { parentId },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        select: { id: true, nameUz: true },
      });
      const expected = new Set(siblings.map((sibling) => sibling.id));
      if (ids.length !== expected.size || new Set(ids).size !== ids.length || ids.some((id) => !expected.has(id))) {
        throw validation('ids', 'Shu darajadagi hamma kategoriyalar bir martadan koʻrsatilishi kerak');
      }
      for (const [position, id] of ids.entries()) {
        await tx.category.update({ where: { id }, data: { position } });
      }
      const names = new Map(siblings.map((sibling) => [sibling.id, sibling.nameUz]));
      const parent = parentId ? await tx.category.findUnique({ where: { id: parentId }, select: { nameUz: true } }) : null;
      await this.audit.recordChange(
        {
          action: 'category.reorder',
          section: 'category',
          entityId: parentId,
          entityLabel: parent?.nameUz ?? 'Asosiy kategoriyalar',
          before: { order: siblings.map((sibling) => sibling.nameUz).join(', ') },
          after: { order: ids.map((id) => names.get(id)).join(', ') },
        },
        tx,
      );
      return { parentId, ids };
    });
  }

  /**
   * O'chirish. Ichida kategoriya bo'lsa — rad. Mahsulotlari bo'lsa — `moveProductsTo` talab qilinadi
   * (mahsulotlar o'sha kategoriyaga ko'chiriladi, har biri jurnalga yoziladi).
   */
  async remove(id: number, moveProductsTo?: number) {
    await this.prisma.$transaction(async (tx) => {
      const category = await tx.category.findUnique({
        where: { id },
        include: { _count: { select: { children: true, products: true } }, slugRedirects: { select: { slug: true } } },
      });
      if (!category) throw notFound();
      if (category._count.children > 0) {
        throw new AppException(
          HttpStatus.CONFLICT,
          CategoryErrorCode.HasChildren,
          'Ichida kategoriyalar bor. Avval ularni oʻchiring yoki boshqa otaga koʻchiring',
          undefined,
          { childCount: category._count.children },
        );
      }

      // «Band kategoriya himoyalangan» (ADM-07): bosh sahifa banneri olib boradigan kategoriya o'chirilsa, banner jimgina
      // bosilmaydigan bo'lib qolardi («Kategoriya») yoki 404 ga olib borardi («Boshqa havola») — avval bannerni o'zgartirish kerak
      const banners = bannersOf(await linkingBanners(tx), { id, slug: category.slug, oldSlugs: category.slugRedirects.map((redirect) => redirect.slug) }, this.siteUrl);
      if (banners.length > 0) {
        throw new AppException(
          HttpStatus.CONFLICT,
          CategoryErrorCode.HasBanners,
          `Bu kategoriyaga ${banners.length} ta banner olib boradi: ${banners.map((banner) => `«${banner.title}»`).join(', ')}. ` +
            'Avval bannerni boshqa sahifaga yoʻnaltiring yoki oʻchiring',
          undefined,
          { banners },
        );
      }

      const productCount = category._count.products;
      if (productCount > 0) {
        if (moveProductsTo === undefined) {
          throw new AppException(
            HttpStatus.CONFLICT,
            CategoryErrorCode.NotEmpty,
            `Kategoriyada ${productCount} ta mahsulot bor. Oʻchirishdan oldin ularni boshqa kategoriyaga koʻchiring`,
            undefined,
            { productCount },
          );
        }
        if (moveProductsTo === id) throw validation('moveProductsTo', 'Boshqa kategoriyani tanlang');
        const target = await tx.category.findUnique({ where: { id: moveProductsTo }, select: { id: true, nameUz: true } });
        if (!target) throw validation('moveProductsTo', 'Kategoriya topilmadi');

        const products = await tx.product.findMany({ where: { categoryId: id }, select: { id: true, nameUz: true } });
        await tx.product.updateMany({ where: { categoryId: id }, data: { categoryId: target.id, version: { increment: 1 } } });
        for (const product of products) {
          await this.audit.record(
            {
              action: 'product.update',
              section: 'product',
              entityId: product.id,
              entityLabel: product.nameUz,
              changes: { categoryId: { old: id, new: target.id }, reason: `«${category.nameUz}» kategoriyasi oʻchirildi` },
            },
            tx,
          );
        }
      }

      await tx.category.delete({ where: { id } });
      await this.audit.record(
        { action: 'category.delete', section: 'category', entityId: id, entityLabel: category.nameUz, changes: { slug: category.slug, movedProducts: productCount } },
        tx,
      );
    });
    // Ko'chirilgan mahsulotlarga yangi kategoriyaning aksiyalari tegadi
    if (moveProductsTo !== undefined) await this.engine.recalculate();
  }

  // ───────────── Sayt ─────────────

  /**
   * Menyu daraxti: faqat ko'rinadigan kategoriyalar, tartib bo'yicha, nashr etilgan mahsulotlar soni bilan
   * (ota — o'zi va bolalari). Bo'sh kategoriya menyuda ko'rinmaydi (`includeEmpty` — hammasi).
   */
  async publicTree(locale: Locale, includeEmpty: boolean) {
    const [categories, counts] = await Promise.all([
      this.prisma.category.findMany({
        where: { parentId: null, isVisible: true },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        include: {
          icon: { select: { storageKey: true } },
          children: { where: { isVisible: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }], include: { icon: { select: { storageKey: true } } } },
        },
      }),
      this.productCounts(),
    ]);

    const iconUrl = (value: { storageKey: string } | null) => (value ? this.storage.publicUrl(value.storageKey) : null);
    const tree = categories.map((category) => ({
      id: category.id,
      slug: category.slug,
      nameUz: category.nameUz,
      nameRu: category.nameRu,
      showOnHome: category.showOnHome,
      iconUrl: iconUrl(category.icon),
      children: category.children.map((child) => ({ id: child.id, slug: child.slug, nameUz: child.nameUz, nameRu: child.nameRu, iconUrl: iconUrl(child.icon) })),
    }));
    return { items: buildMenuTree(tree, counts.published, locale, includeEmpty) };
  }

  /** Kategoriya sahifasi. Eski havola → `movedTo`; yashirilgan (yoki otasi yashirilgan) → 404. */
  async publicBySlug(slug: string, locale: Locale) {
    const category = await this.prisma.category.findUnique({
      where: { slug },
      include: {
        parent: { select: { slug: true, nameUz: true, nameRu: true, isVisible: true } },
        children: { where: { isVisible: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }], select: { id: true, slug: true, nameUz: true, nameRu: true } },
      },
    });
    if (!category) {
      const redirect = await this.prisma.categorySlugRedirect.findUnique({ where: { slug }, select: { category: { select: { slug: true } } } });
      if (redirect) return { movedTo: redirect.category.slug };
      throw notFound();
    }
    if (!category.isVisible || (category.parent && !category.parent.isVisible)) throw notFound();

    const counts = await this.productCounts();
    const children = category.children.map((child) => ({
      slug: child.slug,
      name: localized(child.nameUz, child.nameRu, locale),
      count: counts.published.get(child.id) ?? 0,
    }));
    const parent = category.parent && { slug: category.parent.slug, name: localized(category.parent.nameUz, category.parent.nameRu, locale) };
    const name = localized(category.nameUz, category.nameRu, locale);
    return {
      found: {
        slug: category.slug,
        name,
        parent,
        breadcrumbs: [...(parent ? [parent] : []), { slug: category.slug, name }],
        count: (counts.published.get(category.id) ?? 0) + children.reduce((sum, child) => sum + child.count, 0),
        children,
        /** Google uchun: sarlavha bo'sh bo'lsa — nomi (sayt « — Tarvuz market» qo'shadi), tavsif bo'sh bo'lsa — null (saytdagi umumiy matn) */
        seo: {
          title: localized(category.seoTitleUz, category.seoTitleRu, locale) ?? name,
          description: localized(category.seoDescriptionUz, category.seoDescriptionRu, locale),
        },
      },
    };
  }

  // ───────────── Ichki ─────────────

  private async productCounts(): Promise<Counts> {
    const rows = await this.prisma.product.groupBy({
      by: ['categoryId', 'status'],
      where: { categoryId: { not: null } },
      _count: { _all: true },
      orderBy: { categoryId: 'asc' },
    });
    const all = new Map<number, number>();
    const published = new Map<number, number>();
    for (const row of rows) {
      const count = (row._count as { _all: number })._all;
      const id = row.categoryId!;
      all.set(id, (all.get(id) ?? 0) + count);
      if (row.status === ProductStatus.PUBLISHED) published.set(id, (published.get(id) ?? 0) + count);
    }
    return { all, published };
  }

  private async assertParent(tx: Tx, parentId: number) {
    const parent = await tx.category.findUnique({ where: { id: parentId }, select: { parentId: true } });
    if (!parent) throw validation('parentId', 'Ota kategoriya topilmadi');
    if (parent.parentId !== null) {
      throw new AppException(HttpStatus.BAD_REQUEST, CategoryErrorCode.InvalidParent, 'Kategoriya faqat 2 darajali: ichki kategoriyaga bola qoʻshib boʻlmaydi', [
        { field: 'parentId', message: 'Faqat asosiy kategoriya ota boʻla oladi' },
      ]);
    }
  }

  private async assertMedia(tx: Tx, iconId: number) {
    if (!(await tx.media.findUnique({ where: { id: iconId }, select: { id: true } }))) throw validation('iconId', 'Rasm topilmadi');
  }

  private async nextPosition(tx: Tx, parentId: number | null) {
    const last = await tx.category.aggregate({ where: { parentId }, _max: { position: true } });
    return (last._max.position ?? -1) + 1;
  }

  /** Band havola: aniq berilgan bo'lsa 409; nomdan bo'lsa «-2», «-3». Boshqa kategoriyaning eski havolasi ham band. */
  private async allocateSlug(tx: Tx, source: string, categoryId: number | undefined, explicit: boolean): Promise<string> {
    const base = explicit ? source : slugify(source, 120) || 'kategoriya';
    for (let n = 1; n < 1_000; n++) {
      const candidate = n === 1 ? base : `${base.slice(0, 120 - String(n).length - 1).replace(/-+$/, '')}-${n}`;
      const taken =
        (await tx.category.findFirst({ where: { slug: candidate, ...(categoryId ? { NOT: { id: categoryId } } : {}) }, select: { id: true } })) ??
        (await tx.categorySlugRedirect.findFirst({ where: { slug: candidate, ...(categoryId ? { NOT: { categoryId } } : {}) }, select: { slug: true } }));
      if (!taken) return candidate;
      if (explicit) {
        throw new AppException(HttpStatus.CONFLICT, CategoryErrorCode.SlugTaken, 'Bu havola band', [{ field: 'slug', message: 'Bu havola boshqa kategoriyada bor' }]);
      }
    }
    throw new AppException(HttpStatus.CONFLICT, CategoryErrorCode.SlugTaken, 'Bu havola band');
  }
}
