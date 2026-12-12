import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Res, UseInterceptors } from '@nestjs/common';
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
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthAdmin } from '../auth/auth.types.js';
import { CurrentAdmin, Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { XLSX_CONTENT_TYPE } from '../common/xlsx.js';
import { AdminRole } from '../generated/prisma/enums.js';
import {
  adminExportSchema,
  adminListSchema,
  bulkActionSchema,
  createProductSchema,
  productDraftSchema,
  productIdSchema,
  updateProductSchema,
} from './product.schemas.js';
import type { AdminProductFilter, AdminProductListQuery, BulkActionBody, CreateProductBody, ProductDraftBody, UpdateProductBody } from './product.schemas.js';
import { canSeeCost, HideCostFromManager, withoutCost } from './cost-visibility.js';
import { ProductErrorCode, ProductsService } from './products.service.js';

/** Menejer yuborgan tannarx e'tiborga olinmaydi: uni ko'rmaydi ham, o'zgartira ham olmaydi */
function costFor<T extends { costPrice?: number | null }>(admin: AuthAdmin, body: T): T {
  if (canSeeCost(admin)) return body;
  const { costPrice: _ignored, ...rest } = body;
  return rest as T;
}

const listItem = {
  id: 1,
  sku: 'NF-1001',
  slug: 'paxta-futbolka-oversize-oq',
  nameUz: 'Paxta futbolka, oversize, oq',
  nameRu: 'Хлопковая футболка оверсайз, белый',
  status: 'PUBLISHED',
  statusLabel: 'Nashr etilgan',
  category: { id: 6, name: 'Futbolkalar', path: 'Kiyim › Futbolkalar' },
  price: 189_000,
  salePrice: 151_000,
  effectivePrice: 151_000,
  discountPercent: 20,
  costPrice: 104_000,
  stock: 12,
  isMadeToOrder: false,
  availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 12 },
  isNew: true,
  isHit: false,
  viewCount: 320,
  orderCount: 14,
  image: { url: 'http://localhost:9100/nafis-media/products/1/main.jpg', alt: null, width: 1200, height: 1500 },
  version: 3,
  publishedAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-12-03T09:00:00.000Z',
};

const conflict = errorExample(
  HttpStatus.CONFLICT,
  '/admin/products/1',
  undefined,
  ProductErrorCode.VersionConflict,
  "Bu mahsulotni siz ochganingizdan keyin boshqa admin o'zgartirdi. Sahifani yangilab, o'zgarishlaringizni qayta kiriting",
  { currentVersion: 4, updatedAt: '2026-12-03T09:05:00.000Z' },
);
const notFound = errorExample(HttpStatus.NOT_FOUND, '/admin/products/999', undefined, ErrorCode.NotFound, 'Mahsulot topilmadi');
const validation = errorExample(
  HttpStatus.BAD_REQUEST,
  '/admin/products',
  [
    { field: 'price', message: "Manfiy bo'lmasligi kerak" },
    { field: 'shortDescriptionUz', message: "Qisqa tavsif ko'pi bilan 160 belgi" },
  ],
  ErrorCode.Validation,
  "Ma'lumotlar noto'g'ri to'ldirilgan",
);

/** Mahsulotlar bo'limi: Administrator va Menejer. Tannarx (`costPrice`) — faqat Administratorga (cost-visibility.ts). */
@ApiTags('Admin · Mahsulotlar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/products', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Begona saytdan so‘rov (CSRF)' })
@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
@UseInterceptors(HideCostFromManager)
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @ApiOperation({
    summary: "Ro'yxat: qidiruv (nom, artikul), holat, kategoriya (bolalari bilan), qoldiq, aksiya; saralash va sahifalash",
    description: '`statusCounts` — «Hammasi / Nashr / Qoralama / Yashirilgan» tablari uchun (holat filtrisiz). Menejer javobida `costPrice` yo‘q.',
  })
  @ApiOkResponse({ example: { items: [listItem], total: 48, page: 1, pageSize: 20, statusCounts: { all: 48, DRAFT: 4, PUBLISHED: 41, HIDDEN: 3 } } })
  list(@Query({ schema: adminListSchema }) query: AdminProductListQuery) {
    return this.products.list(query);
  }

  @Get('export')
  @ApiOperation({ summary: "Excel'ga eksport (ro'yxat filtrlari bilan)" })
  @ApiProduces(XLSX_CONTENT_TYPE)
  @ApiOkResponse({ description: '`mahsulotlar-YYYY-MM-DD.xlsx`: ID, artikul, nomlar, kategoriya, narxlar (tannarx — faqat Administratorga), qoldiq, holat, havola' })
  async export(@Query({ schema: adminExportSchema }) filter: AdminProductFilter, @Res() res: Response, @CurrentAdmin() admin: AuthAdmin) {
    await this.products.export(filter, res, { withCost: canSeeCost(admin) });
  }

  @Post()
  @ApiOperation({
    summary: "Mahsulot qo'shish (standart: qoralama)",
    description:
      "Artikul bo'sh bo'lsa avtomatik (NF-1051…), havola nomdan. Javobdagi `warnings` — masalan narx tannarxdan past. Menejer yuborgan `costPrice` e'tiborga olinmaydi." +
      " Tavsif va to'lov matni — muharrir hujjati yoki HTML: saqlashdan oldin tozalanadi (XSS; docs/editor.md), bo'sh matn — null. Umumiy blok (`sharedBlock`) ichi shablonning joriy matni bilan to'ldiriladi.",
  })
  @ApiCreatedResponse({ description: "To'liq mahsulot (GET /admin/products/:id bilan bir xil)", example: { ...listItem, status: 'DRAFT', version: 1, warnings: [] } })
  @ApiBadRequestResponse({ example: validation })
  @ApiConflictResponse({
    example: errorExample(HttpStatus.CONFLICT, '/admin/products', [{ field: 'sku', message: 'Bu artikul boshqa mahsulotda bor' }], ProductErrorCode.SkuTaken, 'Bu artikul band'),
  })
  create(@Body({ schema: createProductSchema }) body: CreateProductBody, @CurrentAdmin() admin: AuthAdmin) {
    return this.products.create(costFor(admin, body));
  }

  @Post('bulk')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Ommaviy amal: nashr, yashirish, qoralama, o‘chirish, kategoriyaga ko‘chirish',
    description: "Har bir mahsulot alohida bajariladi; xato bo'lganlari `failed` da sababi bilan qaytadi.",
  })
  @ApiOkResponse({
    example: {
      action: 'publish',
      succeeded: [1, 2, 3],
      failed: [{ id: 4, code: ProductErrorCode.NotPublishable, message: "Nashr qilish uchun majburiy maydonlar to'ldirilmagan", fields: [{ field: 'categoryId', message: 'Nashr uchun kategoriya tanlang' }] }],
    },
  })
  bulk(@Body({ schema: bulkActionSchema }) body: BulkActionBody) {
    return this.products.bulk(body);
  }

  @Get(':id')
  @ApiOperation({ summary: "To'liq mahsulot (tahrirlash formasi): rasmlar, xususiyatlar, eski havolalar, avtosaqlangan qoralama, reklama havolalari" })
  @ApiOkResponse({ example: { ...listItem, oldSlugs: ['paxta-futbolka-oq'], draft: null, links: { orderPage: { uz: '/uz/order/paxta-futbolka-oversize-oq' } }, warnings: [] } })
  @ApiNotFoundResponse({ example: notFound })
  get(@Param('id', { schema: productIdSchema }) id: number) {
    return this.products.get(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: "Tahrirlash (faqat yuborilgan maydonlar). `version` majburiy — boshqa admin orada saqlagan bo'lsa 409",
    description:
      "Nom o'zgarsa havola ham o'zgaradi, eskisi 301 bilan yangisiga olib boradi. `attributes` va `images` yuborilsa — to'liq almashtiriladi. Menejer yuborgan `costPrice` e'tiborga olinmaydi." +
      " Tavsif va to'lov matni — muharrir hujjati yoki HTML: saqlashdan oldin tozalanadi (XSS; docs/editor.md), bo'sh matn — null. Umumiy blok (`sharedBlock`) ichi shablonning joriy matni bilan to'ldiriladi.",
  })
  @ApiOkResponse({ example: { ...listItem, version: 4, warnings: [{ code: 'PRICE_BELOW_COST', message: 'Narx tannarxdan past' }] } })
  @ApiBadRequestResponse({ example: validation })
  @ApiNotFoundResponse({ example: notFound })
  @ApiConflictResponse({ description: 'Boshqa admin saqlagan, yoki artikul/havola band', example: conflict })
  update(@Param('id', { schema: productIdSchema }) id: number, @Body({ schema: updateProductSchema }) body: UpdateProductBody, @CurrentAdmin() admin: AuthAdmin) {
    return this.products.update(id, costFor(admin, body));
  }

  @Put(':id/draft')
  @ApiOperation({
    summary: 'Avtosaqlash: formaning joriy holati (saytdagi mahsulotga tegmaydi)',
    description:
      "Versiya oshmaydi, jurnalga yozilmaydi. Forma ichidagi muharrir maydonlari (descriptionUz/Ru, deliveryTermsUz/Ru) ham tozalanadi. Menejer qoralamasidagi `costPrice` saqlanmaydi.",
  })
  @ApiOkResponse({ example: { draftSavedAt: '2026-12-03T09:04:00.000Z' } })
  @ApiNotFoundResponse({ example: notFound })
  saveDraft(@Param('id', { schema: productIdSchema }) id: number, @Body({ schema: productDraftSchema }) body: ProductDraftBody, @CurrentAdmin() admin: AuthAdmin) {
    // Menejer qoralamasida tannarx bo'lmaydi: Administrator uni tiklasa, Menejer yozgan tannarx formaga tushmasin
    return this.products.saveDraft(id, canSeeCost(admin) ? body.data : withoutCost(body.data));
  }

  @Post(':id/duplicate')
  @ApiOperation({ summary: 'Nusxa olish: yangi qoralama, yangi artikul va havola, rasmlar va xususiyatlar bilan' })
  @ApiCreatedResponse({ example: { ...listItem, id: 51, sku: 'NF-1001-2', nameUz: 'Paxta futbolka, oversize, oq (nusxa)', status: 'DRAFT', version: 1 } })
  @ApiNotFoundResponse({ example: notFound })
  duplicate(@Param('id', { schema: productIdSchema }) id: number) {
    return this.products.duplicate(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "O'chirish (buyurtmalar tarixida nom, artikul va narx saqlanib qoladi)" })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ example: notFound })
  async remove(@Param('id', { schema: productIdSchema }) id: number) {
    await this.products.remove(id);
  }
}
