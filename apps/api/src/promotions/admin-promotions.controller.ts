import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseInterceptors } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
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
import { HideCostFromManager } from '../products/cost-visibility.js';
import { createPromotionSchema, previewPromotionSchema, promotionIdSchema, promotionListSchema, updatePromotionSchema } from './promotion.schemas.js';
import type { CreatePromotionBody, PreviewPromotionBody, PromotionListQuery, UpdatePromotionBody } from './promotion.schemas.js';
import { PromotionsService } from './promotions.service.js';

const analysis = {
  scopeCount: 21,
  affectedCount: 21,
  notDiscountedCount: 0,
  sample: [{ id: 1, nameUz: 'Paxta futbolka, oversize, oq', sku: 'NF-1001', price: 189_000, salePrice: 151_000, costPrice: 104_000, discountPercent: 20 }],
  belowCost: [{ id: 13, nameUz: 'Kuzgi kurtka, qora', sku: 'NF-1013', price: 689_000, salePrice: 551_000, costPrice: 586_000 }],
  belowCostCount: 1,
  overlaps: [{ id: 3, name: 'Yangi yil', status: 'SCHEDULED', badge: '−15%', sharedCount: 12 }],
};
const promotion = {
  id: 1,
  nameUz: 'Kuzgi aksiya',
  nameRu: 'Осенняя акция',
  descriptionUz: 'Kuzgi kolleksiyadagi mahsulotlarga',
  descriptionRu: null,
  type: 'PERCENT',
  value: 20,
  rounding: 1_000,
  badge: '−20%',
  scope: 'CATEGORIES',
  productIds: [],
  categoryIds: [1],
  status: 'ACTIVE',
  statusLabel: 'Faol',
  enabled: true,
  startsAt: '2026-11-30T19:00:00.000Z',
  endsAt: '2026-12-31T18:59:00.000Z',
  startsAtLocal: '2026-12-01T00:00',
  endsAtLocal: '2026-12-31T23:59',
  showTimer: true,
  showOnHome: true,
  appliedCount: 16,
};
const warnings = [
  { code: 'SALE_BELOW_COST', message: "1 ta mahsulotda chegirmali narx tannarxdan past bo'ladi", products: analysis.belowCost },
  { code: 'OVERLAP', message: "12 ta mahsulot «Yangi yil» aksiyasida ham bor — eng katta chegirma qo'llanadi", promotion: analysis.overlaps[0] },
];
const notFound = errorExample(HttpStatus.NOT_FOUND, '/admin/promotions/99', undefined, ErrorCode.NotFound, 'Aksiya topilmadi');
const validation = errorExample(
  HttpStatus.BAD_REQUEST,
  '/admin/promotions',
  [
    { field: 'value', message: "Foiz 1 dan 99 gacha bo'lishi kerak" },
    { field: 'endsAt', message: "Tugash vaqti boshlanishdan keyin bo'lishi kerak" },
  ],
  ErrorCode.Validation,
  "Ma'lumotlar noto'g'ri to'ldirilgan",
);

/**
 * Aksiyalar: Administrator va Menejer. Vaqtlar Toshkent vaqtida kiritiladi («2026-12-31T23:59»).
 * Tannarxdan past mahsulotlar ro'yxati ikkalasiga ham, tannarx summasi (`costPrice`) — faqat Administratorga.
 */
@ApiTags('Admin · Aksiyalar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/promotions', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
@UseInterceptors(HideCostFromManager)
@Controller('admin/promotions')
export class AdminPromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  @ApiOperation({ summary: "Ro'yxat: holat tablari soni, faol va rejalashtirilganlar uchun tannarx ogohlantirishi" })
  @ApiOkResponse({ example: { items: [{ ...promotion, belowCostCount: 1, belowCost: analysis.belowCost }], statusCounts: { all: 5, SCHEDULED: 2, ACTIVE: 1, ENDED: 1, DISABLED: 1 } } })
  list(@Query({ schema: promotionListSchema }) query: PromotionListQuery) {
    return this.promotions.list(query);
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Oldindan ko'rish (saqlamasdan): nechta mahsulotga, saytda qanday, tannarxdan past, to'qnashuv",
    description: 'Tahrirlashda `excludePromotionId` — aksiya o‘zi bilan to‘qnashmaydi.',
  })
  @ApiOkResponse({ example: analysis })
  @ApiBadRequestResponse({ example: validation })
  preview(@Body({ schema: previewPromotionSchema }) body: PreviewPromotionBody) {
    return this.promotions.preview(body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Bitta aksiya va uning tahlili' })
  @ApiOkResponse({ example: { ...promotion, analysis } })
  @ApiNotFoundResponse({ example: notFound })
  get(@Param('id', { schema: promotionIdSchema }) id: number) {
    return this.promotions.get(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Aksiya yaratish',
    description:
      "Boshlanish vaqti kelgan bo'lsa darhol «Faol», aks holda «Rejalashtirilgan» — vaqtida o'zi yoqiladi va o'chadi. Narxlar darhol qayta hisoblanadi. `warnings` — tannarx va to'qnashuv.",
  })
  @ApiCreatedResponse({ example: { ...promotion, analysis, warnings } })
  @ApiBadRequestResponse({ example: validation })
  create(@Body({ schema: createPromotionSchema }) body: CreatePromotionBody) {
    return this.promotions.create(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Tahrirlash (faol aksiya o‘zgarishi saytda darhol ko‘rinadi)' })
  @ApiOkResponse({ example: { ...promotion, analysis, warnings } })
  @ApiBadRequestResponse({ example: validation })
  @ApiNotFoundResponse({ example: notFound })
  update(@Param('id', { schema: promotionIdSchema }) id: number, @Body({ schema: updatePromotionSchema }) body: UpdatePromotionBody) {
    return this.promotions.update(id, body);
  }

  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '«Saytda» o‘chirish: muddatidan qat‘i nazar to‘xtaydi, narxlar darhol qaytadi' })
  @ApiOkResponse({ example: { ...promotion, status: 'DISABLED', statusLabel: "O'chirilgan", enabled: false, appliedCount: 0 } })
  @ApiNotFoundResponse({ example: notFound })
  disable(@Param('id', { schema: promotionIdSchema }) id: number) {
    return this.promotions.setEnabled(id, false);
  }

  @Post(':id/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '«Saytda» yoqish: holat vaqt bo‘yicha (faol, rejalashtirilgan yoki tugagan)' })
  @ApiOkResponse({ example: promotion })
  @ApiNotFoundResponse({ example: notFound })
  enable(@Param('id', { schema: promotionIdSchema }) id: number) {
    return this.promotions.setEnabled(id, true);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "O'chirish (narxlar darhol qayta hisoblanadi; buyurtmalar tarixi qoladi)" })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ example: notFound })
  async remove(@Param('id', { schema: promotionIdSchema }) id: number) {
    await this.promotions.remove(id);
  }
}
