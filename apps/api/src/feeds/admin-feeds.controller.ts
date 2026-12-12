import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { type FeedQuery, feedQuerySchema } from './feeds.controller.js';
import { FEED_EXCLUSION, MetaFeedService } from './meta-feed.service.js';

/** Katalog feed holati: mahsulotlarni ham Menejer boshqaradi — ikkala rol */
@ApiTags('Admin · Katalog feed')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/feeds/meta', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Begona saytdan so‘rov (CSRF)' })
@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
@Controller('admin/feeds')
export class AdminFeedsController {
  constructor(private readonly feeds: MetaFeedService) {}

  @Get('meta')
  @ApiOperation({
    summary: 'Meta katalog holati va feedga tushmagan mahsulotlar',
    description:
      "Commerce Manager'ga qo'yiladigan manzil, feeddagi va nashr etilgan mahsulotlar soni, feedga tushmaganlari sababi bilan " +
      `(${Object.keys(FEED_EXCLUSION).join(', ')}), oxirgi yasalgan vaqt va xato (bo'lsa).`,
  })
  @ApiOkResponse({
    example: {
      url: 'https://tarvuz.uz/feeds/meta.xml',
      urls: { uz: 'https://tarvuz.uz/feeds/meta.xml', ru: 'https://tarvuz.uz/feeds/meta.xml?lang=ru' },
      contentIdRule: 'g:id = mahsulot ID si (Pixel va Conversions API content_ids bilan bir xil)',
      lang: 'uz',
      published: 46,
      items: 41,
      excludedCount: 5,
      excluded: [{ id: 17, sku: 'NF-1017', name: 'Charm kamar', reasons: [{ code: 'NO_IMAGE', message: FEED_EXCLUSION.NO_IMAGE }] }],
      generatedAt: '2026-12-07T10:00:00.000Z',
      buildMs: 84,
      stale: false,
      error: null,
    },
  })
  status(@Query({ schema: feedQuerySchema }) query: FeedQuery) {
    return this.feeds.status(query.lang);
  }
}
