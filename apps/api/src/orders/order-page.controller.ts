import { Controller, Get, HttpStatus, Param, Query, Req, Res } from '@nestjs/common';
import { ApiBadRequestResponse, ApiMovedPermanentlyResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { RateLimit } from '../auth/rate-limit.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { langQuerySchema, slugParamSchema } from '../products/product.schemas.js';
import type { LangQuery } from '../products/product.schemas.js';
import { OrderPageService } from './order-page.service.js';

/** Reklama uchun buyurtma sahifasi: `/uz/order/<slug>` shu ma'lumot bilan quriladi. */
@ApiTags('Sayt · Buyurtma')
@Controller('catalog/order-page')
export class OrderPageController {
  constructor(private readonly orderPage: OrderPageService) {}

  @Get(':slug')
  @RateLimit({ scope: 'order-page', limit: 120, windowSeconds: 60 })
  @ApiOperation({
    summary: 'Buyurtma sahifasi uchun hamma maʼlumot bitta soʻrovda',
    description:
      'status: AVAILABLE — buyurtma berish mumkin; SOLD_OUT — tugagan (mahsulot va takliflar bilan); UNAVAILABLE — sotuvdan olingan (faqat nomi va takliflar). ' +
      "404 faqat bunday mahsulot hech qachon bo'lmagan bo'lsa. Eski havola → 301, query (utm) saqlanadi. Buyurtma: `POST /orders` (`source: ORDER_PAGE`).",
  })
  @ApiOkResponse({
    example: {
      status: 'AVAILABLE',
      statusLabel: null,
      product: {
        id: 1,
        slug: 'paxta-futbolka-oversize-oq',
        name: 'Paxta futbolka, oversize, oq',
        price: 239_000,
        salePrice: 189_000,
        discountPercent: 21,
        saleEndsAt: '2026-12-18T18:59:00.000Z',
        availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 12 },
        promotion: { id: 1, name: 'Kuzgi aksiya', endsAt: '2026-12-18T18:59:00.000Z', showTimer: true },
        description: { type: 'doc', content: [] },
        deliveryTerms: { source: 'default', content: { type: 'doc', content: [] } },
      },
      suggestions: [],
      benefits: [{ title: 'Koʻrib, keyin toʻlaysiz', text: 'Toʻlov mahsulot qoʻlingizga yetganda' }],
      faq: [{ question: 'Oldindan toʻlov kerakmi?', answer: 'Yoʻq. Mahsulotni koʻrib, yoqsa toʻlaysiz.' }],
      contacts: { phone: '+998901234567', telegram: 'tarvuz_market', instagram: 'tarvuz.market', address: 'Toshkent, Chilonzor tumani', workingHours: 'Har kuni 9:00–21:00' },
      legalPages: { offer: 'ommaviy-oferta', privacy: 'maxfiylik-siyosati', delivery: 'yetkazib-berish-va-tolov' },
      seo: { title: 'Paxta futbolka, oversize, oq', description: 'Tarvuz market · Paxta 100%', path: '/uz/order/paxta-futbolka-oversize-oq', canonicalPath: '/uz/product/paxta-futbolka-oversize-oq' },
    },
  })
  @ApiMovedPermanentlyResponse({
    example: { statusCode: 301, code: 'MOVED_PERMANENTLY', slug: 'paxta-futbolka-oversize-oq', location: '/catalog/order-page/paxta-futbolka-oversize-oq?lang=uz&utm_source=instagram' },
  })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/catalog/order-page/paxta-futbolka?lang=en', [{ field: 'lang', message: 'Noto‘g‘ri variant: quyidagilardan biri kutilgan "uz"|"ru"' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
  })
  @ApiNotFoundResponse({ example: errorExample(HttpStatus.NOT_FOUND, '/catalog/order-page/yoq', undefined, ErrorCode.NotFound, 'Mahsulot topilmadi') })
  @ApiTooManyRequestsResponse({
    description: "Bitta IP'dan daqiqada 120 tadan ko'p (botlarga qarshi)",
    example: errorExample(HttpStatus.TOO_MANY_REQUESTS, '/catalog/order-page/paxta-futbolka', undefined, ErrorCode.TooManyRequests, "So'rovlar juda ko'p, birozdan keyin urinib ko'ring", { retryAfterSeconds: 42 }),
  })
  async get(
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Query({ schema: langQuerySchema }) query: LangQuery,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.orderPage.get(slug, query.lang);
    if (!('movedTo' in result)) return result;

    const search = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    const location = `/catalog/order-page/${encodeURIComponent(result.movedTo)}${search}`;
    res.status(HttpStatus.MOVED_PERMANENTLY).setHeader('Location', location);
    return { statusCode: HttpStatus.MOVED_PERMANENTLY, code: 'MOVED_PERMANENTLY', slug: result.movedTo, location };
  }
}
