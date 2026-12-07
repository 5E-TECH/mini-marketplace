import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBadRequestResponse, ApiOperation, ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import { RateLimit } from '../auth/rate-limit.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { type ProductViewBody, productViewSchema, type SearchTrackBody, searchTrackSchema, type VisitBody, visitSchema } from './tracking.schemas.js';
import { TrackingService } from './tracking.service.js';

const userAgent = (req: Request) => req.get('user-agent')?.slice(0, 500) ?? null;

/**
 * Sayt brauzeri yuboradi (sendBeacon yoki fetch keepalive). Javobni kutish shart emas.
 * Sanash qoidasi: docs/analytics.md.
 */
@ApiTags('Sayt · Statistika')
@Controller('track')
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Post('product-view')
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit({ scope: 'track', limit: 300, windowSeconds: 60 })
  @ApiOperation({
    summary: 'Mahsulot ko‘rildi',
    description:
      "Mahsulot sahifasi brauzerda ochilganda (SSR'da emas). Bitta sessiyada bir mahsulot bir kunda (Toshkent) bir marta sanaladi; " +
      "botlar (Google, Meta, Telegram ko'rinishi va h.k.) sanalmaydi. `counted: false` — sabab bilan, xato emas.",
  })
  @ApiAcceptedResponse({ example: { counted: true } })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, '/track/product-view', [{ field: 'sessionId', message: 'sessionId: 8–64 belgi (lotin harflari, raqam, - yoki _)' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  @ApiTooManyRequestsResponse({ description: 'Bitta IP dan daqiqasiga 300 tadan ko‘p' })
  productView(@Body({ schema: productViewSchema }) body: ProductViewBody, @Req() req: Request) {
    return this.tracking.productView(body, userAgent(req));
  }

  @Post('visit')
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit({ scope: 'track', limit: 300, windowSeconds: 60 })
  @ApiOperation({
    summary: 'Reklama bilan kirish (bosish)',
    description:
      "Sayt UTM bilan ochilganda (birinchi sahifa). Reklama havolalari jadvalidagi «bosishlar» shundan. " +
      "Bitta sessiyada bir kunda bir xil manba va sahifa uchun bir marta; UTM'siz kirish sanalmaydi (`no_utm`).",
  })
  @ApiAcceptedResponse({ example: { counted: false, reason: 'duplicate' } })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, '/track/visit', [{ field: 'path', message: 'path — sahifa yo‘li' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  @ApiTooManyRequestsResponse({ description: 'Bitta IP dan daqiqasiga 300 tadan ko‘p' })
  visit(@Body({ schema: visitSchema }) body: VisitBody, @Req() req: Request) {
    return this.tracking.visit(body, userAgent(req));
  }

  @Post('search')
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit({ scope: 'track', limit: 300, windowSeconds: 60 })
  @ApiOperation({
    summary: 'Qidiruv bajarildi (mashhur so‘rovlar)',
    description:
      "Natijalar sahifasi brauzerda ochilganda (yozish paytida emas). Bitta sessiyada bir kunda bir xil so'rov bir marta, botlar sanalmaydi; " +
      "2 harfdan qisqa — `too_short`. Natijalar soni serverda hisoblanadi (`results`): natija bermagan so'rov mashhurlar ro'yxatiga chiqmaydi.",
  })
  @ApiAcceptedResponse({ example: { counted: true, results: 6 } })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, '/track/search', [{ field: 'query', message: 'query — qidirilgan matn' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  @ApiTooManyRequestsResponse({ description: 'Bitta IP dan daqiqasiga 300 tadan ko‘p' })
  search(@Body({ schema: searchTrackSchema }) body: SearchTrackBody, @Req() req: Request) {
    return this.tracking.searched(body, userAgent(req));
  }
}
