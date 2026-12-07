import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBadRequestResponse, ApiOperation, ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import { isBot } from '../analytics/bot-filter.js';
import { clientInfo } from '../auth/auth.types.js';
import { readCookie } from '../auth/cookies.js';
import { RateLimit } from '../auth/rate-limit.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { cleanBrowserId, eventTime, fbcFromClick } from './meta-event.js';
import { MetaEventsService } from './meta-events.service.js';
import { type TrackMetaBody, trackMetaSchema } from './meta.schemas.js';

/**
 * Brauzer hodisalarining server nusxasi (Conversions API). Sayt Pixel'ga yuborgan hodisani shu yerga ham
 * bir xil `eventId` bilan yuboradi — Meta ikkalasini bitta deb hisoblaydi, bloklovchi Pixel'ni to'xtatsa server nusxasi yetadi.
 */
@ApiTags('Sayt · Statistika')
@Controller('track')
export class TrackMetaController {
  constructor(private readonly meta: MetaEventsService) {}

  @Post('meta')
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit({ scope: 'track-meta', limit: 300, windowSeconds: 60 })
  @ApiOperation({
    summary: 'Meta hodisasi (Conversions API nusxasi)',
    description:
      "Pixel'dagi hodisa (PageView, ViewContent, AddToCart, InitiateCheckout, Contact) — o'sha `eventId` bilan. " +
      "Purchase bu yerga yuborilmaydi: uni buyurtma yaratilganda server o'zi yuboradi. IP va user agent so'rovdan, " +
      "`fbp`/`fbc` — body'dan yoki `_fbp`/`_fbc` cookie'dan; `_fbc` bo'lmasa `fbclid` dan yasaladi. " +
      "`accepted: false` — sabab bilan (bot, sozlanmagan, begona sahifa), xato emas.",
  })
  @ApiAcceptedResponse({ example: { accepted: true } })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, '/track/meta', [{ field: 'event', message: 'event: PageView, ViewContent, AddToCart, InitiateCheckout, Contact' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  @ApiTooManyRequestsResponse({ description: 'Bitta IP dan daqiqasiga 300 tadan ko‘p' })
  async track(@Body({ schema: trackMetaSchema }) body: TrackMetaBody, @Req() req: Request) {
    const client = clientInfo(req);
    if (isBot(client.userAgent)) return { accepted: false, reason: 'bot' };
    if (!this.meta.isSiteUrl(body.sourceUrl)) return { accepted: false, reason: 'foreign_url' };
    if (!(await this.meta.configured())) return { accepted: false, reason: 'not_configured' };

    const now = new Date();
    await this.meta.browser({
      name: body.event,
      eventId: body.eventId,
      time: eventTime(now, now),
      sourceUrl: body.sourceUrl,
      ip: client.ip,
      userAgent: client.userAgent,
      fbp: cleanBrowserId(body.fbp) ?? cleanBrowserId(readCookie(req, '_fbp')),
      fbc: cleanBrowserId(body.fbc) ?? cleanBrowserId(readCookie(req, '_fbc')) ?? fbcFromClick(body.fbclid, now),
      ...(body.contentIds?.length ? { contentIds: body.contentIds } : {}),
      ...(body.value !== undefined ? { value: body.value } : {}),
      ...(body.numItems !== undefined ? { numItems: body.numItems } : {}),
    });
    return { accepted: true };
  }
}
