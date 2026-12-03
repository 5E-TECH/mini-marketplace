import { Body, Controller, Headers, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiOperation, ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { clientInfo } from '../auth/auth.types.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { createOrderSchema, IDEMPOTENCY_KEY, quoteSchema } from './order.schemas.js';
import type { CreateOrderBody, QuoteBody } from './order.schemas.js';
import { OrderErrorCode, OrdersService } from './orders.service.js';

const receipt = {
  number: 1048,
  publicToken: '4d6f1c1e-8a0b-4c4e-9a59-0d8f7a1e2b3c',
  status: 'NEW',
  createdAt: '2026-12-03T09:15:00.000Z',
  items: [{ productId: 1, sku: 'NF-1001', name: 'Paxta futbolka, oversize, oq', quantity: 2, basePrice: 189_000, unitPrice: 151_000, lineTotal: 302_000 }],
  itemsTotal: 378_000,
  discount: 76_000,
  subtotal: 302_000,
  deliveryFee: 30_000,
  total: 332_000,
  priceChanges: [],
  tracking: { eventId: '0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f', value: 332_000, currency: 'UZS', contentIds: ['1'], numItems: 2 },
};

/** Sayt: savat narxi va buyurtma (savat, «Bir klikda», reklama buyurtma sahifasi — bitta endpoint). */
@ApiTags('Sayt · Buyurtma')
@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('cart/quote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Savat: joriy narxlar, chegirma, yetkazish, mavjudlik — buyurtma bermasdan',
    description: "`price` — mijoz ko'rgan narx: farq bo'lsa `priceChanges` da. Sotuvda yo'q yoki qoldiq yetmasa — `problems` da.",
  })
  @ApiOkResponse({
    example: {
      items: [{ productId: 1, slug: 'paxta-futbolka-oversize-oq', sku: 'NF-1001', name: 'Paxta futbolka, oversize, oq', quantity: 2, basePrice: 189_000, unitPrice: 151_000, lineTotal: 302_000, discount: 76_000, promotionId: 1, maxQuantity: 12 }],
      problems: [{ productId: 7, code: 'INSUFFICIENT_STOCK', message: '«Kuzgi kurtka, qora» dan faqat 1 dona bor', available: 1 }],
      priceChanges: [{ productId: 1, name: 'Paxta futbolka, oversize, oq', was: 189_000, now: 151_000 }],
      itemsTotal: 378_000,
      discount: 76_000,
      subtotal: 302_000,
      deliveryFee: 30_000,
      deliveryNote: null,
      total: 332_000,
    },
  })
  quote(@Body({ schema: quoteSchema }) body: QuoteBody) {
    return this.orders.quote(body);
  }

  @Post('orders')
  @ApiOperation({
    summary: 'Buyurtma berish',
    description:
      "Narx serverda hisoblanadi (yuborilgan narx hisobga olinmaydi). Bir xil `Idempotency-Key` bilan takror yuborish — o'sha buyurtma (200). " +
      "Bitta IP'dan daqiqada 5 tadan ko'p — 429. `tracking` — Meta Purchase uchun (event_id).",
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Takroriy bosishdan himoya: savat ochilganda yaratilgan tasodifiy satr' })
  @ApiCreatedResponse({ example: receipt })
  @ApiOkResponse({ description: 'Takroriy yuborish — avval yaratilgan buyurtma' })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/orders', [
      { field: 'phone', message: "Telefon raqam noto'g'ri. Masalan: 90 123 45 67" },
      { field: 'address', message: 'Kuryer uchun manzilni kiriting' },
    ], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
  })
  @ApiConflictResponse({
    description: 'Mahsulot sotuvdan olingan yoki qoldiq yetmaydi — savat tozalanmaydi',
    example: errorExample(HttpStatus.CONFLICT, '/orders', undefined, OrderErrorCode.CartProblems, "Savatdagi ba'zi mahsulotlar o'zgardi — tekshirib, qayta yuboring", {
      problems: [{ productId: 7, code: 'UNAVAILABLE', message: 'Mahsulot sotuvda yo‘q' }],
    }),
  })
  @ApiTooManyRequestsResponse({ example: errorExample(HttpStatus.TOO_MANY_REQUESTS, '/orders', undefined, ErrorCode.TooManyRequests, "Buyurtmalar juda ko'p. Birozdan keyin qayta urinib ko'ring", { retryAfterSeconds: 42 }) })
  async create(
    @Body({ schema: createOrderSchema }) body: CreateOrderBody,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const key = idempotencyKey?.trim() || undefined;
    if (key && !IDEMPOTENCY_KEY.test(key)) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", [
        { field: 'Idempotency-Key', message: '8–100 belgi: lotin harflari, raqam, - yoki _' },
      ]);
    }
    const result = await this.orders.create(body, key, clientInfo(req));
    if (result.replayed) res.status(HttpStatus.OK);
    return result.order;
  }
}
