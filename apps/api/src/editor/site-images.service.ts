import { Injectable } from '@nestjs/common';
import { parseVariants, pictureSources } from '../media/media.views.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import type { EditorDoc } from './editor.schema.js';
import { type EditorImageFile, imageKeys, withImageFiles } from './site-images.js';

/**
 * Saytga beriladigan muharrir matnidagi rasmlar (mahsulot tavsifi, «To'lov va yetkazish», statik sahifa) —
 * mahsulot galereyasidagidek siqilgan variantlar bilan. Muharrir faqat asl fayl manzilini saqlaydi (2560 px gacha,
 * ~1–2 MB); usiz telefon 180 px lik rasm uchun ham asl faylni yuklardi (FE-12 Q, FE-14 TC7).
 */
@Injectable()
export class SiteImagesService {
  /** O'z xotiramizning ochiq manzili (`EditorService.forSite` rasm manzilini shunga o'giradi) */
  private readonly mediaBase: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {
    this.mediaBase = storage.publicUrl('');
  }

  /**
   * `forSite` dan o'tgan hujjatlar → rasmlariga `sources`, `naturalWidth`, `naturalHeight` qo'shilgan nusxalar
   * (tartibi o'zgarmaydi). Hamma hujjat uchun bitta so'rov; rasm bo'lmasa — so'rovsiz.
   */
  async attach<T extends (EditorDoc | null)[]>(...docs: T): Promise<T> {
    const keys = imageKeys(docs, this.mediaBase);
    if (!keys.length) return docs;
    const rows = await this.prisma.media.findMany({
      where: { storageKey: { in: keys }, mimeType: { startsWith: 'image/' } },
      select: { storageKey: true, width: true, height: true, variants: true },
    });
    const files = new Map<string, EditorImageFile>(
      rows.map((row) => [row.storageKey, { width: row.width, height: row.height, sources: pictureSources(parseVariants(row.variants), this.storage) }]),
    );
    return docs.map((doc) => withImageFiles(doc, this.mediaBase, files)) as T;
  }
}
