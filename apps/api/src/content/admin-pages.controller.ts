import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { createPageSchema, pageDraftSchema, pageIdSchema, updatePageSchema } from './pages.schemas.js';
import type { CreatePageBody, PageDraftBody, UpdatePageBody } from './pages.schemas.js';
import { PageErrorCode, PagesService } from './pages.service.js';

const PATH = '/admin/pages';
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const pageExample = {
  id: 4,
  slug: 'ommaviy-oferta',
  titleUz: 'Ommaviy oferta',
  titleRu: null,
  contentUz: doc('Ushbu oferta…'),
  contentRu: null,
  status: 'PUBLISHED',
  statusLabel: 'Nashr etilgan',
  showInFooter: true,
  position: 3,
  seoTitleUz: null,
  seoTitleRu: null,
  seoDescriptionUz: null,
  seoDescriptionRu: null,
  draft: null,
  draftSavedAt: null,
  version: 2,
  publishedAt: '2026-11-01T11:12:00.000Z',
  createdAt: '2026-11-01T11:12:00.000Z',
  updatedAt: '2026-11-01T11:12:00.000Z',
  isSystem: true,
  languages: { uz: true, ru: false },
  warnings: [{ code: 'RU_MISSING', message: '«Ommaviy oferta» sahifasining ruscha matni yoʻq — rus tilidagi saytda oʻzbekcha matn chiqadi' }],
};
const notFound = errorExample(HttpStatus.NOT_FOUND, `${PATH}/99`, undefined, ErrorCode.NotFound, 'Sahifa topilmadi');
const slugTaken = errorExample(HttpStatus.CONFLICT, PATH, [{ field: 'slug', message: 'Bu manzil boshqa sahifada ishlatilgan' }], PageErrorCode.SlugTaken, 'Bu manzil band — boshqasini tanlang');

/** Statik sahifalar. `@Roles` yo'q — faqat Administrator. */
@ApiTags('Admin · Sahifalar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, PATH, undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Menejer', example: errorExample(HttpStatus.FORBIDDEN, PATH, undefined, ErrorCode.Forbidden, "Bu bo'lim uchun ruxsat yo'q") })
@Controller('admin/pages')
export class AdminPagesController {
  constructor(private readonly pages: PagesService) {}

  @Get()
  @ApiOperation({ summary: "Sahifalar ro'yxati", description: '`ruMissing` — ruscha matn yo‘q (rus saytida o‘zbekcha chiqadi). `isSystem` — doimiy sahifa: manzili o‘zgarmaydi, o‘chirilmaydi.' })
  @ApiOkResponse({
    example: {
      items: [
        { id: 4, slug: 'ommaviy-oferta', titleUz: 'Ommaviy oferta', status: 'PUBLISHED', statusLabel: 'Nashr etilgan', showInFooter: true, position: 3, isSystem: true, ruMissing: true, updatedAt: '2026-11-01T11:12:00.000Z' },
      ],
    },
  })
  list() {
    return this.pages.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Sahifa (tahrirlash uchun)' })
  @ApiOkResponse({ example: pageExample })
  @ApiNotFoundResponse({ example: notFound })
  get(@Param('id', { schema: pageIdSchema }) id: number) {
    return this.pages.get(id);
  }

  @Post()
  @ApiOperation({
    summary: "Sahifa qo'shish",
    description: "`slug` bo'sh bo'lsa — o'zbekcha sarlavhadan. Standart: qoralama, footerda yo'q. Matn — muharrir hujjati yoki HTML: saqlashdan oldin tozalanadi (XSS; docs/editor.md).",
  })
  @ApiCreatedResponse({ example: { ...pageExample, id: 6, slug: 'qaytarish-shartlari', isSystem: false } })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'titleUz', message: 'Sarlavhani kiriting' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  @ApiConflictResponse({ example: slugTaken })
  create(@Body({ schema: createPageSchema }) body: CreatePageBody) {
    return this.pages.create(body);
  }

  @Patch(':id')
  @ApiOperation({
    summary: "Sahifani o'zgartirish",
    description: "`version` bilan: boshqa admin orada saqlagan bo'lsa — 409 VERSION_CONFLICT. Qoralama — saytda 404, adminda bor. Saytda 1 daqiqa ichida ko'rinadi.",
  })
  @ApiOkResponse({ example: pageExample })
  @ApiBadRequestResponse({
    examples: {
      SYSTEM_PAGE: {
        summary: 'Doimiy sahifa manzili',
        value: errorExample(HttpStatus.BAD_REQUEST, `${PATH}/4`, [{ field: 'slug', message: "Doimiy sahifa manzili o'zgarmaydi" }], PageErrorCode.SystemPage, "Bu doimiy sahifa — manzilini o'zgartirib bo'lmaydi (sayt va buyurtma formasi unga havola qiladi)"),
      },
      VALIDATION: {
        summary: 'Noto‘g‘ri manzil',
        value: errorExample(HttpStatus.BAD_REQUEST, `${PATH}/6`, [{ field: 'slug', message: 'Manzil: kichik lotin harflari, raqam va «-» (masalan, qaytarish-shartlari)' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
      },
    },
  })
  @ApiConflictResponse({
    examples: {
      SLUG_TAKEN: { summary: 'Manzil band', value: slugTaken },
      VERSION_CONFLICT: {
        summary: 'Boshqa admin saqlagan',
        value: errorExample(HttpStatus.CONFLICT, `${PATH}/4`, undefined, PageErrorCode.VersionConflict, "Bu sahifani boshqa admin o'zgartirdi. Sahifani yangilang", { currentVersion: 3 }),
      },
    },
  })
  @ApiNotFoundResponse({ example: notFound })
  update(@Param('id', { schema: pageIdSchema }) id: number, @Body({ schema: updatePageSchema }) body: UpdatePageBody) {
    return this.pages.update(id, body);
  }

  @Put(':id/draft')
  @ApiOperation({ summary: 'Avtosaqlash (qoralama)', description: "Nashr etilgan matnga tegmaydi, versiyani oshirmaydi. Saqlanganda tozalanadi." })
  @ApiOkResponse({ example: { draftSavedAt: '2026-12-06T09:04:00.000Z' } })
  @ApiNotFoundResponse({ example: notFound })
  saveDraft(@Param('id', { schema: pageIdSchema }) id: number, @Body({ schema: pageDraftSchema }) body: PageDraftBody) {
    return this.pages.saveDraft(id, body.data);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Sahifani o'chirish", description: "Doimiy sahifalarni o'chirib bo'lmaydi (409) — ularni qoralama qilish mumkin." })
  @ApiNoContentResponse()
  @ApiConflictResponse({ example: errorExample(HttpStatus.CONFLICT, `${PATH}/1`, undefined, PageErrorCode.SystemPage, "Bu doimiy sahifa — o'chirib bo'lmaydi. Saytda ko'rinmasin desangiz, qoralama qiling") })
  @ApiNotFoundResponse({ example: notFound })
  async remove(@Param('id', { schema: pageIdSchema }) id: number) {
    await this.pages.remove(id);
  }
}
