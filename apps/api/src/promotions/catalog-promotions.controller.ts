import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { publicPromotionsSchema } from './promotion.schemas.js';
import type { PublicPromotionsQuery } from './promotion.schemas.js';
import { PromotionsService } from './promotions.service.js';

/** Aksiyalar sahifasi va bosh sahifadagi «Aksiyalar» bloki. */
@ApiTags('Sayt · Katalog')
@Controller('catalog/promotions')
export class CatalogPromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  @ApiOperation({
    summary: 'Faol aksiyalar (mahsulotlari bilan) va «Tez orada»',
    description:
      "Mahsulotlar soni — shu aksiya narxi qo'yilgan nashr etilgan mahsulotlar (mahsulot ikki aksiyada bo'lsa — faqat katta chegirmalisida). Aksiya mahsulotlari: `/catalog/products?promotion=<id>`.",
  })
  @ApiOkResponse({
    example: {
      active: [
        {
          id: 1,
          name: 'Kuzgi aksiya',
          description: 'Kuzgi kolleksiyadagi mahsulotlarga',
          badge: '−20%',
          type: 'PERCENT',
          value: 20,
          startsAt: '2026-11-30T19:00:00.000Z',
          endsAt: '2026-12-31T18:59:00.000Z',
          showTimer: true,
          showOnHome: true,
          productCount: 16,
        },
      ],
      upcoming: [{ id: 3, name: 'Yangi yil', badge: '−15%', startsAt: '2026-12-19T19:00:00.000Z', endsAt: '2026-12-31T18:59:00.000Z' }],
      totals: { active: 1, products: 16 },
    },
  })
  list(@Query({ schema: publicPromotionsSchema }) query: PublicPromotionsQuery) {
    return this.promotions.publicList(query.lang);
  }
}
