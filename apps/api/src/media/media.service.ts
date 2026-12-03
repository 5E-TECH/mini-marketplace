import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { InjectQueue } from '@nestjs/bullmq';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { AppException, ErrorCode } from '../common/errors.js';
import type { Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import { MediaStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PUBLIC_PREFIX, StorageService } from '../storage/storage.service.js';
import { detectFileKind, type FileKind } from './file-kind.js';
import { BrokenImageError, ImagePipeline, type RenderedImage } from './image-pipeline.js';
import { MB, MEDIA_QUEUE, MediaJob, SIZE_LIMITS, ALLOWED_TYPES_TEXT } from './media.constants.js';
import { mediaView, type StoredVariant } from './media.views.js';
import { unsafeSvgReason } from './svg-guard.js';

export const MediaErrorCode = {
  NoFiles: 'NO_FILES',
  TooManyFiles: 'TOO_MANY_FILES',
  UnsupportedType: 'UNSUPPORTED_FILE_TYPE',
  TooLarge: 'FILE_TOO_LARGE',
  BrokenImage: 'BROKEN_IMAGE',
  UnsafeSvg: 'UNSAFE_SVG',
  InUse: 'MEDIA_IN_USE',
  StorageUnavailable: 'STORAGE_UNAVAILABLE',
} as const;

/** Yuklangan fayl (multer diskka yozgan) */
export interface UploadedFile {
  path: string;
  originalname: string;
  size: number;
}

/** Tekshirilgan va xotiraga yozishga tayyor fayl */
interface Prepared {
  originalName: string;
  kind: 'image' | 'video';
  mime: string;
  ext: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  /** Rasm — tozalangan bufer; video — diskdagi fayl (o'zgarishsiz) */
  body: { buffer: Buffer } | { path: string };
}

const mb = (bytes: number) => `${(bytes / MB).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} MB`;
// eslint-disable-next-line no-control-regex -- fayl nomidagi boshqaruv belgilari olib tashlanadi
const cleanName = (name: string) => name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 255) || 'fayl';

/**
 * Rasm va video yuklash. Fayl turi ichidagi baytlar bo'yicha aniqlanadi; rasm darhol tozalanadi
 * (EXIF burilishi qo'llanadi, GPS va boshqa metadata olib tashlanadi) va saytda ko'rinadi;
 * WebP/AVIF variantlar va OG-rasm fon navbatida tayyorlanadi.
 */
@Injectable()
export class MediaService {
  private readonly logger = new Logger('Media');
  private readonly retryDelayMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly pipeline: ImagePipeline,
    @InjectQueue(MEDIA_QUEUE) private readonly queue: Queue<{ mediaId: number }>,
    config: ConfigService<Env, true>,
  ) {
    this.retryDelayMs = config.get('MEDIA_RETRY_DELAY_MS', { infer: true });
  }

  /** Bir nechta fayl: avval hammasi tekshiriladi (bittasi yaroqsiz bo'lsa — hech biri saqlanmaydi), keyin tartib bilan saqlanadi */
  async upload(files: UploadedFile[]) {
    try {
      if (!files.length) {
        throw new AppException(HttpStatus.BAD_REQUEST, MediaErrorCode.NoFiles, 'Fayl tanlanmagan', [{ field: 'files', message: 'Kamida bitta fayl tanlang' }]);
      }
      const prepared: Prepared[] = [];
      for (const [index, file] of files.entries()) prepared.push(await this.prepare(file, index, files.length));

      const created = [];
      for (const item of prepared) created.push(await this.store(item));
      return created.map((media) => mediaView(media, this.storage));
    } finally {
      await Promise.all(files.map((file) => rm(file.path, { force: true })));
    }
  }

  async get(id: number) {
    return mediaView(await this.find(id), this.storage);
  }

  async find(id: number) {
    const media = await this.prisma.media.findUnique({ where: { id } });
    if (!media) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Fayl topilmadi');
    return media;
  }

  /** Fon navbati: WebP/AVIF o'lchamlari va OG-rasm. Asl rasm shu vaqtda ham ko'rinib turadi. */
  async process(mediaId: number): Promise<{ skipped: true } | { variants: number }> {
    const media = await this.prisma.media.findUnique({ where: { id: mediaId } });
    if (!media || media.status === MediaStatus.READY || !media.mimeType.startsWith('image/')) return { skipped: true };

    const original = await this.storage.get(media.storageKey);
    const folder = media.storageKey.slice(0, media.storageKey.lastIndexOf('/'));
    const rendered = [...(await this.pipeline.variants(original)), await this.pipeline.og(original)];
    const variants: StoredVariant[] = [];
    for (const item of rendered) {
      const key = item.purpose === 'og' ? `${folder}/og.${item.ext}` : `${folder}/w${item.width}.${item.ext}`;
      await this.storage.put(key, item.buffer, item.mime);
      variants.push({ format: item.format, purpose: item.purpose, width: item.width, height: item.height, key, sizeBytes: item.buffer.length });
    }
    await this.prisma.media.update({
      where: { id: mediaId },
      data: { status: MediaStatus.READY, variants: variants as unknown as Prisma.InputJsonArray, errorMessage: null },
    });
    return { variants: variants.length };
  }

  /** Oxirgi urinish ham yiqildi: holat FAILED, sababi saqlanadi (asl rasm baribir ko'rinadi) */
  async markFailed(mediaId: number, reason: string) {
    await this.prisma.media.updateMany({
      where: { id: mediaId, status: { not: MediaStatus.READY } },
      data: { status: MediaStatus.FAILED, errorMessage: `Siqib bo'lmadi: ${reason}`.slice(0, 300) },
    });
  }

  async enqueue(mediaId: number, jobId = `media-${mediaId}`) {
    await this.queue.add(MediaJob.Process, { mediaId }, {
      jobId,
      attempts: 4,
      backoff: { type: 'exponential', delay: this.retryDelayMs },
      removeOnComplete: true,
      removeOnFail: { age: 7 * 24 * 3600 },
    });
  }

  private async prepare(file: UploadedFile, index: number, total: number): Promise<Prepared> {
    const originalName = cleanName(file.originalname);
    // Bir nechta fayl bo'lsa — qaysi biri ekani (tartib raqami bilan)
    const who = `«${originalName}»${total > 1 ? ` (${index + 1}-fayl)` : ''}`;
    const field = total > 1 ? `files.${index}` : 'files';
    const kind = await detectFileKind(file.path);

    if (kind.kind === 'rejected') {
      throw new AppException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, MediaErrorCode.UnsupportedType, `${who}: ${kind.reason}. Ruxsat etilgan: ${ALLOWED_TYPES_TEXT}`, [
        { field, message: kind.reason },
      ]);
    }
    this.assertSize(file, kind, who, field);

    if (kind.kind === 'video') {
      return { originalName, kind: 'video', mime: kind.mime, ext: kind.ext, sizeBytes: file.size, width: null, height: null, body: { path: file.path } };
    }

    let image: RenderedImage;
    try {
      if (kind.kind === 'svg') {
        const reason = unsafeSvgReason(await readFile(file.path, 'utf8'));
        if (reason) {
          throw new AppException(HttpStatus.BAD_REQUEST, MediaErrorCode.UnsafeSvg, `${who}: SVG ichida ${reason} bor — xavfsizlik uchun qabul qilinmaydi`, [
            { field, message: `SVG ichida ${reason} bor` },
          ]);
        }
        image = await this.pipeline.svgToPng(file.path);
      } else {
        image = await this.pipeline.normalize(file.path, kind.mime);
      }
    } catch (error) {
      if (!(error instanceof BrokenImageError)) throw error;
      this.logger.warn(`Buzilgan rasm rad etildi: ${error.message}`);
      throw new AppException(HttpStatus.BAD_REQUEST, MediaErrorCode.BrokenImage, `${who}: rasm buzilgan yoki o'qib bo'lmaydi. Boshqa faylni tanlang`, [
        { field, message: "Rasm buzilgan yoki o'qib bo'lmaydi" },
      ]);
    }
    return {
      originalName,
      kind: 'image',
      mime: image.mime,
      ext: image.ext,
      sizeBytes: image.buffer.length,
      width: image.width,
      height: image.height,
      body: { buffer: image.buffer },
    };
  }

  private assertSize(file: UploadedFile, kind: Exclude<FileKind, { kind: 'rejected' }>, who: string, field: string) {
    const limit = SIZE_LIMITS[kind.kind];
    if (file.size <= limit) return;
    const what = kind.kind === 'video' ? 'Video' : kind.kind === 'svg' ? 'SVG' : 'Rasm';
    throw new AppException(HttpStatus.PAYLOAD_TOO_LARGE, MediaErrorCode.TooLarge, `${who} — ${mb(file.size)}. ${what} ko'pi bilan ${mb(limit)} bo'lishi mumkin`, [
      { field, message: `${what} ko'pi bilan ${mb(limit)}` },
    ]);
  }

  private async store(item: Prepared) {
    const now = new Date();
    // Faqat `media/` ochiq o'qiladi (StorageService) — fayllar shu papkada bo'lishi shart
    const folder = `${PUBLIC_PREFIX}${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}`;
    const key = `${folder}/original.${item.ext}`;
    try {
      if ('buffer' in item.body) await this.storage.put(key, item.body.buffer, item.mime);
      else await this.storage.put(key, createReadStream(item.body.path), item.mime, item.sizeBytes);
    } catch (error) {
      this.logger.error(`Fayl xotirasiga yozilmadi: ${(error as Error).message}`);
      throw new AppException(HttpStatus.SERVICE_UNAVAILABLE, MediaErrorCode.StorageUnavailable, "Fayl xotirasi vaqtincha ishlamayapti. Birozdan keyin qayta urinib ko'ring");
    }

    const media = await this.prisma.media.create({
      data: {
        storageKey: key,
        originalName: item.originalName,
        mimeType: item.mime,
        sizeBytes: item.sizeBytes,
        width: item.width,
        height: item.height,
        status: item.kind === 'video' ? MediaStatus.READY : MediaStatus.PENDING,
      },
    });
    if (item.kind === 'image') {
      // Navbatga tushmasa — rasm baribir ko'rinadi; tozalash vazifasi keyinroq qayta navbatga qo'yadi
      await this.enqueue(media.id).catch((error: Error) => this.logger.error(`#${media.id} siqish navbatiga qo'yilmadi: ${error.message}`));
    }
    return media;
  }
}
