import { Body, Controller, Get, HttpStatus, Param, Patch, Query, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { XLSX_CONTENT_TYPE } from '../common/xlsx.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { orderFilterSchema, orderIdSchema, orderListSchema, updateOrderSchema } from './order.schemas.js';
import type { OrderFilter, OrderListQuery, UpdateOrderBody } from './order.schemas.js';
import { OrderErrorCode, OrdersService } from './orders.service.js';

const row = {
  id: 1048,
  number: 1048,
  createdAt: '2026-12-03T09:15:00.000Z',
  status: 'NEW',
  statusLabel: 'Yangi',
  customerName: 'Aziz Karimov',
  customerPhone: '+998901234567',
  total: 468_000,
  source: 'ORDER_PAGE',
  sourceLabel: 'Buyurtma sahifasi',
  utm: 'instagram / kuzgi_aksiya',
  itemsCount: 2,
  version: 1,
};
const notFound = errorExample(HttpStatus.NOT_FOUND, '/admin/orders/9999', undefined, ErrorCode.NotFound, 'Buyurtma topilmadi');

/** Buyurtmalar: Administrator va Menejer. */
@ApiTags('Admin · Buyurtmalar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/orders', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({
    summary: "Ro'yxat: holat, sana (Toshkent kuni), manba, utm_source (`direct` — UTMsiz), qidiruv (ism, telefon yoki uning oxirgi raqamlari, raqam)",
    description:
      "`total` va `totalSum` — filtrga mos son va summa (Excel bilan bir xil); `revenue` — tushum, bekor qilinganlarsiz (dashboard bilan bir xil); `statusCounts` — tablar uchun.",
  })
  @ApiOkResponse({ example: { items: [row], page: 1, pageSize: 20, total: 85, totalSum: 24_680_000, revenue: 24_300_000, statusCounts: { all: 85, NEW: 3, CONFIRMED: 6, SHIPPED: 4, DELIVERED: 70, CANCELLED: 2 } } })
  list(@Query({ schema: orderListSchema }) query: OrderListQuery) {
    return this.orders.list(query);
  }

  @Get('export')
  @ApiOperation({ summary: "Excel'ga eksport (ro'yxat filtrlari bilan)" })
  @ApiProduces(XLSX_CONTENT_TYPE)
  @ApiOkResponse({ description: '`buyurtmalar-YYYY-MM-DD.xlsx`' })
  async export(@Query({ schema: orderFilterSchema }) filter: OrderFilter, @Res() res: Response) {
    await this.orders.export(filter, res);
  }

  @Get(':id')
  @ApiOperation({ summary: "Tafsilot: mijoz, mahsulotlar (o'chirilgan mahsulot nomi bilan), yetkazish, UTM, ruxsat etilgan holatlar, tarix" })
  @ApiOkResponse({
    example: {
      ...row,
      items: [{ id: 1, productId: null, productSlug: null, sku: 'NF-1013', productName: 'Kuzgi kurtka, qora', basePrice: 689_000, unitPrice: 551_000, quantity: 1, lineTotal: 551_000, stockDeducted: 0 }],
      allowedTransitions: [{ status: 'CONFIRMED', label: 'Tasdiqlandi' }, { status: 'CANCELLED', label: 'Bekor qilindi' }],
      history: [{ at: '2026-12-03T09:15:00.000Z', actor: 'Mijoz', action: 'Buyurtma qabul qilindi', summary: "Jami: 468 000; Manba: Buyurtma sahifasi" }],
    },
  })
  @ApiNotFoundResponse({ example: notFound })
  get(@Param('id', { schema: orderIdSchema }) id: number) {
    return this.orders.get(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Holat, ichki izoh, yetkazish narxi va manzil. `version` majburiy',
    description: 'Yangi → Tasdiqlandi → Yuborildi → Yetkazildi; tugamaganini bekor qilish mumkin (sabab bilan). Tasdiqlanganda qoldiq ayriladi, bekor qilinsa qaytadi.',
  })
  @ApiOkResponse({ example: { ...row, status: 'CONFIRMED', statusLabel: 'Tasdiqlandi', version: 2 } })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/orders/1048', undefined, OrderErrorCode.InvalidTransition, "«Yetkazildi» holatidan «Yangi»ga o'tib bo'lmaydi", { allowed: [] }),
  })
  @ApiConflictResponse({
    description: 'Boshqa menejer orada o‘zgartirgan, yoki qoldiq yetmaydi',
    example: errorExample(HttpStatus.CONFLICT, '/admin/orders/1048', undefined, OrderErrorCode.VersionConflict, "Bu buyurtmani boshqa menejer o'zgartirdi. Sahifani yangilang", {
      currentVersion: 3,
      status: 'CONFIRMED',
    }),
  })
  @ApiNotFoundResponse({ example: notFound })
  update(@Param('id', { schema: orderIdSchema }) id: number, @Body({ schema: updateOrderSchema }) body: UpdateOrderBody) {
    return this.orders.update(id, body);
  }
}
