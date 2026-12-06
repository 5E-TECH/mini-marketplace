import { createHash } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppException, ErrorCode, ValidationException } from '../common/errors.js';
import { type EditorTemplate, Prisma } from '../generated/prisma/client.js';
import { foldersInContent, MediaCleanupService } from '../media/media-cleanup.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { EditorDoc, EditorNode } from './editor.schema.js';
import { EditorService } from './editor.service.js';
import { fieldLang, filledBlock, plainText, PRODUCT_DOC_FIELDS, type ProductDocField, replaceSharedBlocks, sharedTemplateIds } from './shared-blocks.js';
import type { CreateTemplateBody, DeleteTemplateQuery, TemplateListQuery, UpdateTemplateBody } from './templates.schemas.js';

type Tx = Prisma.TransactionClient;
export type ProductDocs = Partial<Record<ProductDocField, EditorDoc | null>>;

export const TemplateErrorCode = {
  NameTaken: 'TEMPLATE_NAME_TAKEN',
  InUse: 'TEMPLATE_IN_USE',
} as const;

const notFound = () => new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Shablon topilmadi');
const jsonValue = (value: EditorDoc) => value as unknown as Prisma.InputJsonValue;
const json = (value: EditorDoc | null) => (value === null ? Prisma.DbNull : jsonValue(value));
const marker = (doc: unknown) => (doc === null || doc === undefined ? null : `matn #${createHash('sha1').update(JSON.stringify(doc)).digest('hex').slice(0, 8)}`);
const BATCH = 200;

/**
 * Muharrir shablonlari (TZ 6.1). Oddiy shablon — bir bosishda qo'yiladigan nusxa (keyin bog'liq emas).
 * Umumiy blok (`isShared`) — mahsulot matnida `sharedBlock` tuguni sifatida turadi va shablon o'zgarsa,
 * u qo'yilgan hamma mahsulotda bitta tranzaksiyada yangilanadi.
 */
@Injectable()
export class TemplatesService {
  private readonly logger = new Logger('Templates');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly editor: EditorService,
    private readonly mediaCleanup: MediaCleanupService,
  ) {}

  async list(query: TemplateListQuery) {
    const templates = await this.prisma.editorTemplate.findMany({
      where: query.shared === undefined ? {} : { isShared: query.shared },
      orderBy: [{ isShared: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, isShared: true, contentUz: true, updatedAt: true, _count: { select: { usages: true } } },
    });
    return {
      items: templates.map((template) => ({
        id: template.id,
        name: template.name,
        isShared: template.isShared,
        /** Umumiy blok nechta mahsulotda turibdi (oddiy shablon nusxa sifatida qo'yiladi — hisoblanmaydi) */
        usageCount: template.isShared ? template._count.usages : null,
        preview: plainText(template.contentUz),
        updatedAt: template.updatedAt,
      })),
    };
  }

  async get(id: number) {
    const template = await this.prisma.editorTemplate.findUnique({ where: { id } });
    if (!template) throw notFound();
    return this.view(template);
  }

  async create(body: CreateTemplateBody) {
    const contentUz = this.requiredContent(body.contentUz);
    const contentRu = this.editor.clean(body.contentRu, 'contentRu') ?? null;
    const template = await this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(tx, body.name);
      const created = await tx.editorTemplate.create({ data: { name: body.name, contentUz: jsonValue(contentUz), contentRu: json(contentRu), isShared: body.isShared ?? false } });
      await this.audit.record(
        { action: 'template.create', section: 'template', entityId: created.id, entityLabel: created.name, changes: { isShared: created.isShared } },
        tx,
      );
      return created;
    });
    return this.view(template);
  }

  async update(id: number, body: UpdateTemplateBody) {
    const contentUz = body.contentUz === undefined ? undefined : this.requiredContent(body.contentUz);
    const contentRu = this.editor.clean(body.contentRu, 'contentRu');
    const { before, after, updatedProducts } = await this.prisma.$transaction(async (tx) => {
      // Mahsulot saqlanayotgan paytda umumiy blok matni o'zgarmaydi (va aksincha) — FOR UPDATE / FOR SHARE
      const [locked] = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM editor_templates WHERE id = ${id} FOR UPDATE`;
      if (!locked) throw notFound();
      const previous = await tx.editorTemplate.findUniqueOrThrow({ where: { id } });
      if (body.name !== undefined && body.name.toLowerCase() !== previous.name.toLowerCase()) await this.assertNameFree(tx, body.name, id);
      const next = await tx.editorTemplate.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(contentUz !== undefined ? { contentUz: jsonValue(contentUz) } : {}),
          ...(contentRu !== undefined ? { contentRu: json(contentRu) } : {}),
        },
      });
      const contentChanged = JSON.stringify([previous.contentUz, previous.contentRu]) !== JSON.stringify([next.contentUz, next.contentRu]);
      const changedProducts = next.isShared && contentChanged ? await this.propagate(tx, next) : 0;
      await this.audit.recordChange(
        {
          action: 'template.update',
          section: 'template',
          entityId: id,
          entityLabel: next.name,
          before: this.auditView(previous),
          after: { ...this.auditView(next), ...(changedProducts ? { updatedProducts: changedProducts } : {}) },
        },
        tx,
      );
      return { before: previous, after: next, updatedProducts: changedProducts };
    });
    await this.cleanupMedia(before, after);
    return { ...(await this.view(after)), updatedProducts };
  }

  async remove(id: number, query: DeleteTemplateQuery) {
    const removed = await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM editor_templates WHERE id = ${id} FOR UPDATE`;
      if (!locked) throw notFound();
      const template = await tx.editorTemplate.findUniqueOrThrow({ where: { id } });
      const usages = template.isShared
        ? await tx.productTemplateUsage.findMany({ where: { templateId: id }, select: { product: { select: { id: true, nameUz: true, sku: true } } }, orderBy: { productId: 'asc' } })
        : [];
      if (usages.length && !query.confirm) {
        throw new AppException(
          HttpStatus.CONFLICT,
          TemplateErrorCode.InUse,
          `Bu umumiy blok ${usages.length} ta mahsulotda ishlatilgan. O'chirish uchun tasdiqlang (?confirm=true)`,
          undefined,
          { usageCount: usages.length, products: usages.slice(0, 20).map(({ product }) => ({ id: product.id, name: product.nameUz, sku: product.sku })) },
        );
      }
      const updatedProducts = usages.length
        ? await this.rewriteProducts(
            tx,
            usages.map(({ product }) => product.id),
            id,
            (node) => (query.content === 'keep' ? (node.content ?? []) : []),
          )
        : 0;
      await tx.editorTemplate.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'template.delete',
          section: 'template',
          entityId: id,
          entityLabel: template.name,
          changes: {
            isShared: template.isShared,
            ...(usages.length
              ? { usageCount: usages.length, updatedProducts, content: query.content === 'keep' ? "mahsulotlarda oddiy matn bo'lib qoldi" : 'mahsulotlardan olib tashlandi' }
              : {}),
          },
        },
        tx,
      );
      return template;
    });
    await this.cleanupMedia(removed, null);
  }

  // ───────────── Mahsulot bilan bog'liqlik ─────────────

  /**
   * Mahsulot saqlanganda — tranzaksiya ichida, mahsulot yozilishidan OLDIN chaqiriladi.
   * Umumiy bloklar shablonning joriy matni bilan to'ldiriladi (admin yuborgan eski nusxa emas);
   * o'chirilgan shablon — oddiy matnga aylanadi. `others` — bu safar yuborilmagan maydonlar (bazadagi).
   * `used` — mahsulotda turgan umumiy bloklar (`syncUsages` uchun).
   */
  async fillProduct(tx: Tx, docs: ProductDocs, others: Partial<Record<ProductDocField, unknown>> = {}): Promise<{ docs: ProductDocs; used: number[] }> {
    const ids = [...new Set(PRODUCT_DOC_FIELDS.flatMap((field) => sharedTemplateIds(docs[field] !== undefined ? docs[field] : others[field])))];
    const templates = new Map<number, { contentUz: unknown; contentRu: unknown }>();
    if (ids.length) {
      const rows = await tx.$queryRaw<{ id: number; content_uz: unknown; content_ru: unknown }[]>`
        SELECT id, content_uz, content_ru FROM editor_templates WHERE id = ANY(${ids}::int[]) AND is_shared FOR SHARE`;
      for (const row of rows) templates.set(row.id, { contentUz: row.content_uz, contentRu: row.content_ru });
    }
    const filled: ProductDocs = {};
    for (const field of PRODUCT_DOC_FIELDS) {
      const doc = docs[field];
      if (doc === undefined) continue;
      filled[field] =
        doc &&
        replaceSharedBlocks(doc, (templateId, node) => {
          const template = templates.get(templateId);
          return template ? [filledBlock(templateId, template, fieldLang(field))] : (node.content ?? []);
        });
    }
    return { docs: filled, used: ids.filter((id) => templates.has(id)) };
  }

  /** Qaysi umumiy bloklar shu mahsulotda turgani (o'chirishdan oldin soni ko'rsatiladi) */
  async syncUsages(tx: Tx, productId: number, used: number[]) {
    await tx.productTemplateUsage.deleteMany({ where: { productId, ...(used.length ? { templateId: { notIn: used } } : {}) } });
    if (used.length) await tx.productTemplateUsage.createMany({ data: used.map((templateId) => ({ productId, templateId })), skipDuplicates: true });
  }

  /** Umumiy blok o'zgardi — uni ishlatgan hamma mahsulot matni yangilanadi. Versiya oshmaydi: ochiq formadan saqlansa ham blok qayta to'ldiriladi */
  private async propagate(tx: Tx, template: EditorTemplate): Promise<number> {
    const usages = await tx.productTemplateUsage.findMany({ where: { templateId: template.id }, select: { productId: true } });
    return this.rewriteProducts(
      tx,
      usages.map((usage) => usage.productId),
      template.id,
      (_node, lang) => [filledBlock(template.id, template, lang)],
    );
  }

  private async rewriteProducts(tx: Tx, productIds: number[], templateId: number, replace: (node: EditorNode, lang: 'uz' | 'ru') => EditorNode[]): Promise<number> {
    let changed = 0;
    for (let index = 0; index < productIds.length; index += BATCH) {
      const products = await tx.product.findMany({
        where: { id: { in: productIds.slice(index, index + BATCH) } },
        select: { id: true, descriptionUz: true, descriptionRu: true, deliveryTermsUz: true, deliveryTermsRu: true },
      });
      for (const product of products) {
        const data: Prisma.ProductUpdateInput = {};
        for (const field of PRODUCT_DOC_FIELDS) {
          if (!sharedTemplateIds(product[field]).includes(templateId)) continue;
          data[field] = json(replaceSharedBlocks(product[field], (id, node) => (id === templateId ? replace(node, fieldLang(field)) : [node])));
        }
        if (Object.keys(data).length) {
          await tx.product.update({ where: { id: product.id }, data });
          changed++;
        }
      }
    }
    return changed;
  }

  // ───────────── Ichki ─────────────

  private requiredContent(input: unknown): EditorDoc {
    const doc = this.editor.clean(input, 'contentUz');
    if (!doc) throw new ValidationException([{ field: 'contentUz', message: "Shablon matni bo'sh — matn, rasm yoki boshqa blok qo'shing" }]);
    return doc;
  }

  private async assertNameFree(tx: Tx, name: string, exceptId?: number) {
    const taken = await tx.editorTemplate.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
    if (taken) throw new AppException(HttpStatus.CONFLICT, TemplateErrorCode.NameTaken, `«${name}» nomli shablon bor — boshqa nom tanlang`, [{ field: 'name', message: 'Bu nom band' }]);
  }

  private async view(template: EditorTemplate) {
    const usages = template.isShared
      ? await this.prisma.productTemplateUsage.findMany({
          where: { templateId: template.id },
          select: { product: { select: { id: true, nameUz: true, sku: true } } },
          orderBy: { productId: 'asc' },
        })
      : [];
    return {
      id: template.id,
      name: template.name,
      isShared: template.isShared,
      contentUz: template.contentUz,
      contentRu: template.contentRu,
      usageCount: template.isShared ? usages.length : null,
      /** Umumiy blok turgan mahsulotlar (o'chirishdan oldin ko'rsatish uchun) */
      products: usages.map(({ product }) => ({ id: product.id, name: product.nameUz, sku: product.sku })),
      createdAt: template.createdAt,
      updatedAt: template.updatedAt,
    };
  }

  private auditView(template: EditorTemplate) {
    return { name: template.name, contentUz: marker(template.contentUz), contentRu: marker(template.contentRu) };
  }

  /** O'zgargan/o'chirilgan shablondagi rasmlar — boshqa joyda ishlatilmasa o'chiriladi */
  private async cleanupMedia(before: EditorTemplate, after: EditorTemplate | null) {
    const kept = new Set(after ? foldersInContent(after.contentUz, after.contentRu) : []);
    const gone = foldersInContent(before.contentUz, before.contentRu).filter((folder) => !kept.has(folder));
    if (!gone.length) return;
    await this.mediaCleanup
      .afterProductDeleted([], gone)
      .catch((error: Error) => this.logger.warn(`#${before.id} shablon rasmlari tozalanmadi (kunlik tozalash qayta ko'radi): ${error.message}`));
  }
}
