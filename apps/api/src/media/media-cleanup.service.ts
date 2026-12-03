import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/errors.js';
import { MediaStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { ORPHAN_GRACE_MS, STUCK_PENDING_MS } from './media.constants.js';
import { MediaErrorCode, MediaService } from './media.service.js';

/** Fayl papkasi: `media/2026/12/<uuid>` — muharrir matnida rasm manzili shu satr bilan uchraydi */
export const folderOf = (storageKey: string) => storageKey.slice(0, storageKey.lastIndexOf('/'));
const FOLDER_IN_TEXT = /media\/\d{4}\/\d{2}\/[0-9a-f-]{36}/g;

/** Matndagi (TipTap JSON) hamma media papkalari */
export function foldersInContent(...docs: unknown[]): string[] {
  const text = docs.map((doc) => (doc === null || doc === undefined ? '' : JSON.stringify(doc))).join('\n');
  return [...new Set(text.match(FOLDER_IN_TEXT) ?? [])];
}

/**
 * Ishlatilmay qolgan fayllarni o'chirish (xotirada ham, bazada ham).
 * «Ishlatilmoqda» — mahsulot rasmi, kategoriya ikonkasi, banner yoki muharrir matni (mahsulot tavsifi, to'lov
 * shartlari, sahifa, shablon, sozlama, avtosaqlangan qoralama) ichida manzili bor. Nusxa olingan mahsulot bir xil
 * rasmni ishlatadi — shuning uchun o'chirishdan oldin har doim tekshiriladi.
 */
@Injectable()
export class MediaCleanupService {
  private readonly logger = new Logger('Media');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly media: MediaService,
  ) {}

  /** Berilganlardan qaysilari hali ishlatilmoqda */
  async usedIds(ids: number[]): Promise<Set<number>> {
    if (!ids.length) return new Set();
    const rows = await this.prisma.$queryRaw<{ id: number }[]>`
      WITH m AS (
        SELECT id, regexp_replace(storage_key, '/[^/]+$', '') AS folder FROM media WHERE id = ANY(${ids}::int[])
      )
      SELECT m.id FROM m WHERE
        EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)
        OR EXISTS (SELECT 1 FROM categories c WHERE c.icon_id = m.id)
        OR EXISTS (SELECT 1 FROM banners b WHERE b.desktop_image_id = m.id OR b.mobile_image_id = m.id)
        OR EXISTS (
          SELECT 1 FROM products p WHERE
            concat_ws(' ', p.description_uz::text, p.description_ru::text, p.delivery_terms_uz::text, p.delivery_terms_ru::text, p.draft::text) LIKE '%' || m.folder || '%'
            OR p.draft::text ~ ('"mediaId": ?' || m.id::text || '\\y')
        )
        OR EXISTS (SELECT 1 FROM pages g WHERE concat_ws(' ', g.content_uz::text, g.content_ru::text, g.draft::text) LIKE '%' || m.folder || '%')
        OR EXISTS (SELECT 1 FROM editor_templates e WHERE concat_ws(' ', e.content_uz::text, e.content_ru::text) LIKE '%' || m.folder || '%')
        OR EXISTS (SELECT 1 FROM settings s WHERE s.value::text LIKE '%' || m.folder || '%')`;
    return new Set(rows.map((row) => row.id));
  }

  /** Ishlatilmayotganlarini o'chiradi; qolganlariga tegmaydi. O'chirilganlar ro'yxati qaytadi */
  async deleteIfUnused(ids: number[]): Promise<number[]> {
    const unique = [...new Set(ids)];
    const used = await this.usedIds(unique);
    const candidates = await this.prisma.media.findMany({ where: { id: { in: unique.filter((id) => !used.has(id)) } }, select: { id: true, storageKey: true } });
    const deleted: number[] = [];
    for (const media of candidates) {
      try {
        await this.storage.deletePrefix(`${folderOf(media.storageKey)}/`);
        await this.prisma.media.delete({ where: { id: media.id } });
        deleted.push(media.id);
      } catch (error) {
        // Shu orada bog'langan (P2003) yoki xotira ishlamayapti — keyingi tozalashda qayta ko'riladi
        this.logger.warn(`#${media.id} faylni o'chirib bo'lmadi: ${(error as Error).message}`);
      }
    }
    if (deleted.length) this.logger.log(`${deleted.length} ta ishlatilmagan fayl o'chirildi`);
    return deleted;
  }

  /** Admin «o'chirish»: ishlatilayotgan bo'lsa — 409 */
  async removeOne(id: number) {
    await this.media.find(id);
    const deleted = await this.deleteIfUnused([id]);
    if (!deleted.length) {
      throw new AppException(HttpStatus.CONFLICT, MediaErrorCode.InUse, "Bu fayl ishlatilmoqda (mahsulot, kategoriya, banner yoki matn ichida) — avval u yerdan olib tashlang");
    }
  }

  /** O'chirilgan mahsulot rasmlari va tavsifidagi fayllar (boshqa joyda ishlatilmasa) */
  async afterProductDeleted(mediaIds: number[], contentFolders: string[]) {
    const fromContent = contentFolders.length
      ? await this.prisma.media.findMany({ where: { OR: contentFolders.map((folder) => ({ storageKey: { startsWith: `${folder}/` } })) }, select: { id: true } })
      : [];
    return this.deleteIfUnused([...mediaIds, ...fromContent.map((media) => media.id)]);
  }

  /**
   * Kunlik tozalash: hech qayerga bog'lanmagan eski yuklamalar (24 soatdan ko'p) o'chiriladi;
   * navbatga tushmay qolgan rasmlar qayta navbatga qo'yiladi.
   */
  async sweep(now = new Date()): Promise<{ deleted: number; requeued: number }> {
    const old = await this.prisma.media.findMany({ where: { createdAt: { lt: new Date(now.getTime() - ORPHAN_GRACE_MS) } }, select: { id: true }, orderBy: { id: 'asc' } });
    let deleted = 0;
    for (let index = 0; index < old.length; index += 500) {
      deleted += (await this.deleteIfUnused(old.slice(index, index + 500).map((media) => media.id))).length;
    }

    const stuck = await this.prisma.media.findMany({
      where: { status: MediaStatus.PENDING, createdAt: { lt: new Date(now.getTime() - STUCK_PENDING_MS) }, mimeType: { startsWith: 'image/' } },
      select: { id: true },
    });
    for (const media of stuck) await this.media.enqueue(media.id, `media-${media.id}-retry-${now.getTime()}`);
    return { deleted, requeued: stuck.length };
  }
}

