import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Req, UseInterceptors } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { MediaCleanupService } from './media-cleanup.service.js';
import { MediaErrorCode, MediaService, type UploadedFile } from './media.service.js';
import { MediaUploadInterceptor } from './upload.interceptor.js';

const PATH = '/admin/media';
const mediaIdSchema = z.coerce.number({ error: 'Fayl raqami noto‘g‘ri' }).int('Fayl raqami noto‘g‘ri').positive('Fayl raqami noto‘g‘ri');

const base = 'http://localhost:9100/nafis-media/media/2026/12/0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f';
const mediaExample = {
  id: 41,
  kind: 'image',
  mimeType: 'image/jpeg',
  originalName: 'futbolka-oq.jpg',
  sizeBytes: 412_300,
  width: 2560,
  height: 1920,
  status: 'READY',
  statusLabel: 'Tayyor',
  error: null,
  url: `${base}/original.jpg`,
  sources: [
    { type: 'image/avif', srcset: `${base}/w400.avif 400w, ${base}/w800.avif 800w, ${base}/w1200.avif 1200w, ${base}/w1600.avif 1600w` },
    { type: 'image/webp', srcset: `${base}/w400.webp 400w, ${base}/w800.webp 800w, ${base}/w1200.webp 1200w, ${base}/w1600.webp 1600w` },
  ],
  variants: [{ format: 'webp', purpose: 'responsive', width: 400, height: 300, sizeBytes: 14_210, url: `${base}/w400.webp` }],
  ogImage: { url: `${base}/og.jpg`, width: 1200, height: 630 },
  createdAt: '2026-12-03T10:00:00.000Z',
};

/** Rasm va video yuklash: mahsulot rasmlari, kategoriya ikonkasi, banner, muharrir ichidagi rasm va video. */
@ApiTags('Admin · Fayllar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, PATH, undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Admin panelga kirmagan yoki bloklangan', example: errorExample(HttpStatus.FORBIDDEN, PATH, undefined, ErrorCode.Forbidden, "Bu bo'lim uchun ruxsat yo'q") })
@Controller('admin/media')
@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly cleanup: MediaCleanupService,
  ) {}

  @Post()
  @UseInterceptors(MediaUploadInterceptor)
  @ApiOperation({
    summary: 'Fayl yuklash (1–10 ta)',
    description:
      "`multipart/form-data`, maydon nomi `files`. Turi **ichidagi baytlar** bo'yicha tekshiriladi: JPG, PNG, WebP, AVIF (15 MB gacha), SVG (1 MB, skriptsiz — PNG ga aylantiriladi), " +
      "MP4, WebM (50 MB gacha). Rasm darhol tozalanadi (EXIF burilishi to'g'rilanadi, GPS va boshqa metadata o'chiriladi) va `url` da ko'rinadi; " +
      "`status: PENDING` — WebP/AVIF o'lchamlari va OG-rasm (1200×630) fon navbatida tayyorlanmoqda, `GET /admin/media/:id` bilan tekshiriladi. " +
      "Bittasi yaroqsiz bo'lsa — hech biri saqlanmaydi, xatoda qaysi fayl ekani aytiladi. Javob tartibi yuborilgan tartibda.",
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['files'], properties: { files: { type: 'array', items: { type: 'string', format: 'binary' }, maxItems: 10 } } } })
  @ApiCreatedResponse({ example: [{ ...mediaExample, status: 'PENDING', statusLabel: 'Siqilmoqda', sources: [], variants: [], ogImage: null }] })
  @ApiBadRequestResponse({
    examples: {
      TOO_MANY_FILES: {
        summary: '11 ta fayl',
        value: errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'files', message: "Ko'pi bilan 10 ta fayl" }], MediaErrorCode.TooManyFiles, "Bir martada ko'pi bilan 10 ta fayl yuklash mumkin"),
      },
      BROKEN_IMAGE: {
        summary: 'Buzilgan rasm',
        value: errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'files.2', message: "Rasm buzilgan yoki o'qib bo'lmaydi" }], MediaErrorCode.BrokenImage, "«kurtka.jpg» (3-fayl): rasm buzilgan yoki o'qib bo'lmaydi. Boshqa faylni tanlang"),
      },
      UNSAFE_SVG: {
        summary: 'Skriptli SVG',
        value: errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'files', message: 'SVG ichida skript bor' }], MediaErrorCode.UnsafeSvg, '«logo.svg»: SVG ichida skript bor — xavfsizlik uchun qabul qilinmaydi'),
      },
      NO_FILES: {
        summary: 'Fayl yo‘q',
        value: errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'files', message: 'Kamida bitta fayl tanlang' }], MediaErrorCode.NoFiles, 'Fayl tanlanmagan'),
      },
    },
  })
  @ApiPayloadTooLargeResponse({
    example: errorExample(HttpStatus.PAYLOAD_TOO_LARGE, PATH, [{ field: 'files', message: "Rasm ko'pi bilan 15 MB" }], MediaErrorCode.TooLarge, "«banner.png» — 18,2 MB. Rasm ko'pi bilan 15 MB bo'lishi mumkin"),
  })
  @ApiUnsupportedMediaTypeResponse({
    description: "Nomi `.jpg`, lekin ichi boshqa (masalan, `.exe`) yoki ruxsat etilmagan tur",
    example: errorExample(
      HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      PATH,
      [{ field: 'files', message: 'Bu fayl turi qabul qilinmaydi (ichi: EXE)' }],
      MediaErrorCode.UnsupportedType,
      '«rasm.jpg»: Bu fayl turi qabul qilinmaydi (ichi: EXE). Ruxsat etilgan: JPG, PNG, WebP, AVIF, SVG (rasm) va MP4, WebM (video)',
    ),
  })
  upload(@Req() req: Request) {
    return this.media.upload(((req as Request & { files?: UploadedFile[] }).files ?? []) as UploadedFile[]);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Fayl holati va variantlari', description: '`status`: PENDING — siqilmoqda, READY — tayyor, FAILED — siqib bo‘lmadi (`error`; asl rasm baribir ko‘rinadi).' })
  @ApiOkResponse({ example: mediaExample })
  @ApiNotFoundResponse({ example: errorExample(HttpStatus.NOT_FOUND, `${PATH}/999`, undefined, ErrorCode.NotFound, 'Fayl topilmadi') })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, `${PATH}/abc`, [{ field: 'id', message: 'Fayl raqami noto‘g‘ri' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  get(@Param('id', { schema: mediaIdSchema }) id: number) {
    return this.media.get(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Faylni o'chirish", description: "Faqat hech qayerda ishlatilmayotgan fayl (xotiradan ham o'chadi). Ishlatilmayotgan fayllar har kuni o'zi ham tozalanadi." })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    example: errorExample(HttpStatus.CONFLICT, `${PATH}/41`, undefined, MediaErrorCode.InUse, "Bu fayl ishlatilmoqda (mahsulot, kategoriya, banner yoki matn ichida) — avval u yerdan olib tashlang"),
  })
  @ApiNotFoundResponse({ example: errorExample(HttpStatus.NOT_FOUND, `${PATH}/999`, undefined, ErrorCode.NotFound, 'Fayl topilmadi') })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, `${PATH}/abc`, [{ field: 'id', message: 'Fayl raqami noto‘g‘ri' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  async remove(@Param('id', { schema: mediaIdSchema }) id: number) {
    await this.cleanup.removeOne(id);
  }
}
