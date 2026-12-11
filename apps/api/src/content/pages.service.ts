import { createHash } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { type Locale, localized } from '../common/locale.js';
import { slugify } from '../common/slug.js';
import { Prisma } from '../generated/prisma/client.js';
import { PageStatus } from '../generated/prisma/enums.js';
import { foldersInContent, MediaCleanupService } from '../media/media-cleanup.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { docHasContent } from '../editor/editor-doc.js';
import { EditorService } from '../editor/editor.service.js';
import { SiteImagesService } from '../editor/site-images.service.js';
import type { CreatePageBody, UpdatePageBody } from './pages.schemas.js';

/** Saytning doimiy sahifalari: manzili o'zgarmaydi va o'chirilmaydi (buyurtma formasi, footer, BE-10 shularga havola qiladi) */
export const SYSTEM_PAGES = {
  about: 'biz-haqimizda',
  delivery: 'yetkazib-berish-va-tolov',
  contacts: 'aloqa',
  offer: 'ommaviy-oferta',
  privacy: 'maxfiylik-siyosati',
} as const;
const SYSTEM_SLUGS = new Set<string>(Object.values(SYSTEM_PAGES));
const LEGAL_SLUGS = new Set<string>([SYSTEM_PAGES.offer, SYSTEM_PAGES.privacy]);

export const PageErrorCode = { SlugTaken: 'SLUG_TAKEN', VersionConflict: 'VERSION_CONFLICT', SystemPage: 'SYSTEM_PAGE' } as const;
const PAGE_DOC_FIELDS = ['contentUz', 'contentRu'] as const;

export const PAGE_STATUS_LABELS = { DRAFT: 'Qoralama', PUBLISHED: 'Nashr etilgan' } as const;

type Page = Prisma.PageGetPayload<object>;

const notFound = () => new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Sahifa topilmadi');
const slugTaken = () =>
  new AppException(HttpStatus.CONFLICT, PageErrorCode.SlugTaken, 'Bu manzil band — boshqasini tanlang', [{ field: 'slug', message: 'Bu manzil boshqa sahifada ishlatilgan' }]);

/** Statik sahifalar: Biz haqimizda, Yetkazib berish va to'lov, Aloqa, oferta, maxfiylik va qo'shimchalari */
@Injectable()
export class PagesService {
  private readonly logger = new Logger('Sahifalar');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly mediaCleanup: MediaCleanupService,
    private readonly editor: EditorService,
    private readonly siteImages: SiteImagesService,
  ) {}

  // ───────────── Admin ─────────────

  async list() {
    const [pages, ruEnabled] = await Promise.all([this.prisma.page.findMany({ orderBy: [{ position: 'asc' }, { id: 'asc' }] }), this.ruEnabled()]);
    return {
      items: pages.map((page) => ({
        id: page.id,
        slug: page.slug,
        titleUz: page.titleUz,
        status: page.status,
        statusLabel: PAGE_STATUS_LABELS[page.status],
        showInFooter: page.showInFooter,
        position: page.position,
        isSystem: SYSTEM_SLUGS.has(page.slug),
        /** Ruscha matn yo'q — rus saytida o'zbekcha chiqadi */
        ruMissing: ruEnabled && this.ruMissing(page),
        updatedAt: page.updatedAt,
      })),
    };
  }

  async get(id: number) {
    return this.adminView(await this.find(id));
  }

  async create(input: CreatePageBody) {
    // Muharrir matni: XSS tozalash, HTML → hujjat (BE-13)
    const body = this.editor.cleanFields(input, PAGE_DOC_FIELDS);
    const page = await this.write(async (tx) => {
      const slug = body.slug ?? slugify(body.titleUz);
      if (!slug) throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", [{ field: 'slug', message: 'Manzilni kiriting' }]);
      if (await tx.page.findUnique({ where: { slug }, select: { id: true } })) throw slugTaken();
      const last = await tx.page.aggregate({ _max: { position: true } });
      const status = body.status ?? PageStatus.DRAFT;
      const created = await tx.page.create({
        data: {
          ...this.contentData(body),
          slug,
          titleUz: body.titleUz,
          status,
          showInFooter: body.showInFooter ?? false,
          position: body.position ?? (last._max.position ?? -1) + 1,
          publishedAt: status === PageStatus.PUBLISHED ? new Date() : null,
        },
      });
      await this.audit.record({ action: 'page.create', section: 'page', entityId: created.id, entityLabel: created.titleUz, changes: { slug, status } }, tx);
      return created;
    });
    return this.adminView(page);
  }

  async update(id: number, input: UpdatePageBody) {
    const body = this.editor.cleanFields(input, PAGE_DOC_FIELDS);
    const page = await this.write(async (tx) => {
      const before = await tx.page.findUnique({ where: { id } });
      if (!before) throw notFound();
      if (before.version !== body.version) {
        throw new AppException(HttpStatus.CONFLICT, PageErrorCode.VersionConflict, "Bu sahifani boshqa admin o'zgartirdi. Sahifani yangilang", undefined, { currentVersion: before.version });
      }
      if (body.slug !== undefined && body.slug !== before.slug) {
        if (SYSTEM_SLUGS.has(before.slug)) {
          throw new AppException(HttpStatus.BAD_REQUEST, PageErrorCode.SystemPage, "Bu doimiy sahifa — manzilini o'zgartirib bo'lmaydi (sayt va buyurtma formasi unga havola qiladi)", [
            { field: 'slug', message: "Doimiy sahifa manzili o'zgarmaydi" },
          ]);
        }
        if (await tx.page.findUnique({ where: { slug: body.slug }, select: { id: true } })) throw slugTaken();
      }
      const status = body.status ?? before.status;
      const after = await tx.page
        .update({
          where: { id, version: body.version },
          data: {
            ...this.contentData(body),
            ...(body.slug !== undefined ? { slug: body.slug } : {}),
            ...(body.titleUz !== undefined ? { titleUz: body.titleUz } : {}),
            ...(body.showInFooter !== undefined ? { showInFooter: body.showInFooter } : {}),
            ...(body.position !== undefined ? { position: body.position } : {}),
            status,
            publishedAt: status === PageStatus.PUBLISHED ? (before.publishedAt ?? new Date()) : before.publishedAt,
            draft: Prisma.DbNull,
            draftSavedAt: null,
            version: { increment: 1 },
          },
        })
        .catch((error: unknown) => {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            throw new AppException(HttpStatus.CONFLICT, PageErrorCode.VersionConflict, "Bu sahifani boshqa admin o'zgartirdi. Sahifani yangilang");
          }
          throw error;
        });
      await this.audit.recordChange({ action: 'page.update', section: 'page', entityId: id, entityLabel: after.titleUz, before: this.auditView(before), after: this.auditView(after) }, tx);
      return after;
    });
    return this.adminView(page);
  }

  /** Avtosaqlash: nashr etilgan matnga tegmaydi, versiyani oshirmaydi */
  async saveDraft(id: number, input: Record<string, unknown>) {
    const data = this.editor.cleanDraft(input, PAGE_DOC_FIELDS);
    const draftSavedAt = new Date();
    const { count } = await this.prisma.page.updateMany({ where: { id }, data: { draft: data as Prisma.InputJsonValue, draftSavedAt } });
    if (!count) throw notFound();
    return { draftSavedAt };
  }

  async remove(id: number) {
    const page = await this.write(async (tx) => {
      const found = await tx.page.findUnique({ where: { id } });
      if (!found) throw notFound();
      if (SYSTEM_SLUGS.has(found.slug)) {
        throw new AppException(HttpStatus.CONFLICT, PageErrorCode.SystemPage, "Bu doimiy sahifa — o'chirib bo'lmaydi. Saytda ko'rinmasin desangiz, qoralama qiling");
      }
      await tx.page.delete({ where: { id } });
      await this.audit.record({ action: 'page.delete', section: 'page', entityId: id, entityLabel: found.titleUz, changes: { slug: found.slug } }, tx);
      return found;
    });
    // Matn ichidagi rasmlar — boshqa joyda ishlatilmasa
    await this.mediaCleanup
      .afterProductDeleted([], foldersInContent(page.contentUz, page.contentRu, page.draft))
      .catch((error: Error) => this.logger.warn(`#${id} sahifa rasmlari tozalanmadi: ${error.message}`));
  }

  // ───────────── Sayt ─────────────

  /** Nashr etilgan sahifa; qoralama yoki yo'q — 404. Ruscha matn bo'lmasa — o'zbekcha (`fallback: true`) */
  async publicPage(slug: string, locale: Locale) {
    const page = await this.prisma.page.findUnique({ where: { slug } });
    if (!page || page.status !== PageStatus.PUBLISHED) throw notFound();
    // Saytga qayta tozalanib beriladi (eski yozuvlar ham)
    const contentUz = this.editor.forSite(page.contentUz);
    const contentRu = this.editor.forSite(page.contentRu);
    const ruContent = contentRu !== null;
    const fallback = locale === 'ru' && (!ruContent || !page.titleRu);
    // Matndagi rasmlar — siqilgan variantlari bilan (mahsulot tavsifidagidek)
    const [content] = await this.siteImages.attach(locale === 'ru' && ruContent ? contentRu : contentUz);
    return {
      slug: page.slug,
      title: localized(page.titleUz, page.titleRu, locale),
      content,
      /** Matn qaysi tilda qaytdi (ruscha so'ralgan, lekin yo'q bo'lsa — uz) */
      locale: locale === 'ru' && ruContent ? 'ru' : 'uz',
      fallback,
      seo: {
        title: localized(page.seoTitleUz, page.seoTitleRu, locale) ?? localized(page.titleUz, page.titleRu, locale),
        description: localized(page.seoDescriptionUz, page.seoDescriptionRu, locale),
      },
      updatedAt: page.updatedAt,
    };
  }

  /** Footer: nashr etilgan va «Footerda ko'rsatish» yoqilgan sahifalar */
  async footer(locale: Locale) {
    const pages = await this.prisma.page.findMany({
      where: { status: PageStatus.PUBLISHED, showInFooter: true },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { slug: true, titleUz: true, titleRu: true },
    });
    return pages.map((page) => ({ slug: page.slug, title: localized(page.titleUz, page.titleRu, locale) }));
  }

  // ───────────── Ichki ─────────────

  private async find(id: number) {
    const page = await this.prisma.page.findUnique({ where: { id } });
    if (!page) throw notFound();
    return page;
  }

  private async ruEnabled() {
    return (await this.settings.raw('languages')).ruEnabled !== false;
  }

  private ruMissing(page: Page) {
    return !page.titleRu || !docHasContent(page.contentRu);
  }

  private contentData(body: Partial<CreatePageBody>) {
    const data: Prisma.PageUncheckedUpdateInput = {};
    for (const key of ['titleRu', 'seoTitleUz', 'seoTitleRu', 'seoDescriptionUz', 'seoDescriptionRu'] as const) {
      if (body[key] !== undefined) data[key] = body[key];
    }
    for (const key of ['contentUz', 'contentRu'] as const) {
      if (body[key] !== undefined) data[key] = body[key] === null ? Prisma.DbNull : (body[key] as Prisma.InputJsonValue);
    }
    return data as Prisma.PageUncheckedCreateInput & Prisma.PageUncheckedUpdateInput;
  }

  private async adminView(page: Page) {
    const warnings: { code: string; message: string }[] = [];
    if ((await this.ruEnabled()) && this.ruMissing(page)) {
      warnings.push({ code: 'RU_MISSING', message: `«${page.titleUz}» sahifasining ruscha matni yoʻq — rus tilidagi saytda oʻzbekcha matn chiqadi` });
    }
    if (LEGAL_SLUGS.has(page.slug) && page.status !== PageStatus.PUBLISHED) {
      warnings.push({ code: 'LEGAL_PAGE_HIDDEN', message: "Sahifa qoralamada — buyurtma formasidagi va footerdagi havola ko'rinmaydi" });
    }
    if (!docHasContent(page.contentUz)) warnings.push({ code: 'EMPTY', message: "O'zbekcha matn bo'sh" });
    const { contentUz, contentRu, draft, ...fields } = page;
    return {
      ...fields,
      contentUz,
      contentRu,
      draft,
      statusLabel: PAGE_STATUS_LABELS[page.status],
      isSystem: SYSTEM_SLUGS.has(page.slug),
      languages: { uz: docHasContent(page.contentUz), ru: !this.ruMissing(page) },
      warnings,
    };
  }

  private auditView(page: Page) {
    const marker = (doc: unknown) => (doc === null || doc === undefined ? null : `matn #${createHash('sha1').update(JSON.stringify(doc)).digest('hex').slice(0, 8)}`);
    return {
      slug: page.slug,
      titleUz: page.titleUz,
      titleRu: page.titleRu,
      status: page.status,
      showInFooter: page.showInFooter,
      position: page.position,
      contentUz: marker(page.contentUz),
      contentRu: marker(page.contentRu),
      seoTitleUz: page.seoTitleUz,
      seoTitleRu: page.seoTitleRu,
      seoDescriptionUz: page.seoDescriptionUz,
      seoDescriptionRu: page.seoDescriptionRu,
    };
  }

  private async write<T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(run);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw slugTaken();
      throw error;
    }
  }
}
