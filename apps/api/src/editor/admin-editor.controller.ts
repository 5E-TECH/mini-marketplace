import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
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
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { REMOVED_MESSAGES } from './editor.schema.js';
import { EditorService } from './editor.service.js';
import {
  type CleanContentBody,
  cleanContentSchema,
  type CreateTemplateBody,
  createTemplateSchema,
  type DeleteTemplateQuery,
  deleteTemplateQuerySchema,
  templateIdSchema,
  type TemplateListQuery,
  templateListQuerySchema,
  type UpdateTemplateBody,
  updateTemplateSchema,
} from './templates.schemas.js';
import { TemplateErrorCode, TemplatesService } from './templates.service.js';

const PATH = '/admin/editor/templates';
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const warrantyDoc = {
  type: 'doc',
  content: [
    { type: 'callout', attrs: { variant: 'success' }, content: [{ type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'Kafolat 12 oy' }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Zavod nuqsoni boʻlsa — 14 kun ichida almashtiramiz.' }] },
  ],
};
const templateExample = {
  id: 3,
  name: 'Kafolat',
  isShared: true,
  contentUz: warrantyDoc,
  contentRu: doc('Гарантия 12 месяцев'),
  usageCount: 3,
  products: [{ id: 12, name: 'Qora krossovka', sku: 'NF-1012' }],
  createdAt: '2026-12-06T09:00:00.000Z',
  updatedAt: '2026-12-06T09:30:00.000Z',
};
const validation = errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'contentUz', message: "Shablon matni bo'sh — matn, rasm yoki boshqa blok qo'shing" }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan");
const notFound = errorExample(HttpStatus.NOT_FOUND, `${PATH}/99`, undefined, ErrorCode.NotFound, 'Shablon topilmadi');

/**
 * Muharrir (TZ 6.1): HTML/hujjatni tozalash va shablonlar (umumiy bloklar).
 * Mahsulot tavsifini yozadiganlar uchun — Administrator va Menejer.
 */
@ApiTags('Admin · Muharrir')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, PATH, undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Begona saytdan so‘rov (CSRF)' })
@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
@Controller('admin/editor')
export class AdminEditorController {
  constructor(
    private readonly editor: EditorService,
    private readonly templates: TemplatesService,
  ) {}

  @Post('clean')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Matnni tozalash (oldindan ko‘rish)',
    description:
      'Saqlamaydi. Word, Google Docs yoki boshqa saytdan nusxalangan HTML (yoki hujjat) → toza muharrir hujjati va nima olib tashlangani. ' +
      "Saqlashda (mahsulot, sahifa, sozlama, shablon) xuddi shu tozalash avtomatik bajariladi — bu so'rov faqat adminga ogohlantirish ko'rsatish uchun. " +
      `Olib tashlash sabablari: ${Object.keys(REMOVED_MESSAGES).join(', ')}.`,
  })
  @ApiBody({
    schema: { type: 'object' },
    examples: {
      html: { summary: 'Zararli HTML', value: { content: '<p onclick="steal()">Salom <a href="javascript:alert(1)">bos</a></p><script>alert(1)</script><iframe src="https://evil.example"></iframe>' } },
      word: { summary: 'Word nusxasi', value: { content: '<p class=MsoNormal style="margin:0;font-family:Calibri;font-size:11pt"><b>Kafolat</b> 12 oy<o:p></o:p></p>' } },
    },
  })
  @ApiOkResponse({
    example: {
      doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Salom bos' }] }] },
      removed: [
        { code: 'SCRIPT', message: REMOVED_MESSAGES.SCRIPT, count: 2 },
        { code: 'UNSAFE_LINK', message: REMOVED_MESSAGES.UNSAFE_LINK, count: 1 },
        { code: 'EMBED', message: REMOVED_MESSAGES.EMBED, count: 1 },
      ],
    },
  })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/editor/clean', [{ field: 'content', message: "Matn juda chuqur joylashgan: ichma-ich 40 qavatdan ko'p" }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
  })
  clean(@Body({ schema: cleanContentSchema }) body: CleanContentBody) {
    return this.editor.preview(body.content, { sharedBlocks: body.product });
  }

  @Get('templates')
  @ApiOperation({ summary: 'Shablonlar', description: '`usageCount` — umumiy blok nechta mahsulotda turibdi (oddiy shablon uchun null). `?shared=true` — faqat umumiy bloklar.' })
  @ApiOkResponse({
    example: {
      items: [
        { id: 3, name: 'Kafolat', isShared: true, usageCount: 3, preview: 'Kafolat 12 oy Zavod nuqsoni boʻlsa — 14 kun ichida almashtiramiz.', updatedAt: '2026-12-06T09:30:00.000Z' },
        { id: 1, name: 'Oʻlchamlar jadvali', isShared: false, usageCount: null, preview: 'Oʻlcham Koʻkrak, sm Boʻy, sm', updatedAt: '2026-12-05T12:00:00.000Z' },
      ],
    },
  })
  list(@Query({ schema: templateListQuerySchema }) query: TemplateListQuery) {
    return this.templates.list(query);
  }

  @Get('templates/:id')
  @ApiOperation({ summary: 'Shablon', description: 'Umumiy blok uchun — u turgan mahsulotlar ro‘yxati.' })
  @ApiOkResponse({ example: templateExample })
  @ApiNotFoundResponse({ example: notFound })
  get(@Param('id', { schema: templateIdSchema }) id: number) {
    return this.templates.get(id);
  }

  @Post('templates')
  @ApiOperation({
    summary: 'Shablon saqlash',
    description:
      "`isShared: false` — oddiy shablon: muharrir uning matnini nusxa sifatida qo'yadi. " +
      '`isShared: true` — umumiy blok: mahsulot matniga `{ type: "sharedBlock", attrs: { templateId } }` bo‘lib qo‘yiladi va shablon o‘zgarsa hamma joyda yangilanadi. ' +
      "Turini keyin o'zgartirib bo'lmaydi. Matn HTML ham bo'lishi mumkin — tozalanadi.",
  })
  @ApiBody({ schema: { type: 'object' }, examples: { shared: { summary: 'Umumiy blok', value: { name: 'Kafolat', isShared: true, contentUz: warrantyDoc, contentRu: doc('Гарантия 12 месяцев') } } } })
  @ApiCreatedResponse({ example: { ...templateExample, usageCount: 0, products: [] } })
  @ApiBadRequestResponse({ example: validation })
  @ApiConflictResponse({ example: errorExample(HttpStatus.CONFLICT, PATH, [{ field: 'name', message: 'Bu nom band' }], TemplateErrorCode.NameTaken, '«Kafolat» nomli shablon bor — boshqa nom tanlang') })
  create(@Body({ schema: createTemplateSchema }) body: CreateTemplateBody) {
    return this.templates.create(body);
  }

  @Patch('templates/:id')
  @ApiOperation({
    summary: "Shablonni o'zgartirish",
    description: "Umumiy blok matni o'zgarsa — u turgan hamma mahsulot tavsifi shu so'rovning o'zida yangilanadi (`updatedProducts` — nechta mahsulot).",
  })
  @ApiBody({ schema: { type: 'object' }, examples: { content: { summary: 'Matn', value: { contentUz: doc('Kafolat 24 oy') } } } })
  @ApiOkResponse({ example: { ...templateExample, contentUz: doc('Kafolat 24 oy'), updatedProducts: 3 } })
  @ApiBadRequestResponse({ example: validation })
  @ApiNotFoundResponse({ example: notFound })
  update(@Param('id', { schema: templateIdSchema }) id: number, @Body({ schema: updateTemplateSchema }) body: UpdateTemplateBody) {
    return this.templates.update(id, body);
  }

  @Delete('templates/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: "Shablonni o'chirish",
    description:
      "Umumiy blok mahsulotlarda ishlatilgan bo'lsa — 409 (`details.usageCount` va mahsulotlar), admin tasdiqlagach `?confirm=true`. " +
      "`content=keep` (standart) — mahsulotlarda matn oddiy matn bo'lib qoladi; `content=remove` — mahsulotlardan ham olib tashlanadi.",
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    example: errorExample(HttpStatus.CONFLICT, `${PATH}/3`, undefined, TemplateErrorCode.InUse, "Bu umumiy blok 3 ta mahsulotda ishlatilgan. O'chirish uchun tasdiqlang (?confirm=true)", {
      usageCount: 3,
      products: [{ id: 12, name: 'Qora krossovka', sku: 'NF-1012' }],
    }),
  })
  @ApiNotFoundResponse({ example: notFound })
  async remove(@Param('id', { schema: templateIdSchema }) id: number, @Query({ schema: deleteTemplateQuerySchema }) query: DeleteTemplateQuery) {
    await this.templates.remove(id, query);
  }
}
