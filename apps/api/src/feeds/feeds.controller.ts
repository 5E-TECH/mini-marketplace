import { Controller, Get, HttpStatus, Query, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { errorExample } from '../common/swagger.js';
import { MetaFeedService } from './meta-feed.service.js';

export const feedQuerySchema = z.object({ lang: z.enum(['uz', 'ru'], { error: 'Til: uz yoki ru' }).default('uz') });
export type FeedQuery = z.infer<typeof feedQuerySchema>;

const sample = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>Tarvuz market</title>
    <link>https://tarvuz.uz</link>
    <description>Tarvuz market — mahsulotlar katalogi</description>
    <item>
      <g:id>12</g:id>
      <g:title>Paxta futbolka, oversize</g:title>
      <g:description>100% paxta, erkin bichim…</g:description>
      <g:availability>in stock</g:availability>
      <g:condition>new</g:condition>
      <g:price>239000 UZS</g:price>
      <g:sale_price>189000 UZS</g:sale_price>
      <g:sale_price_effective_date>2026-12-01T00:00+05:00/2026-12-31T23:59+05:00</g:sale_price_effective_date>
      <g:link>https://tarvuz.uz/uz/product/paxta-futbolka-oversize</g:link>
      <g:image_link>https://cdn.tarvuz.uz/media/2026/12/…/original.jpg</g:image_link>
      <g:brand>Tarvuz market</g:brand>
      <g:product_type>Kiyim &gt; Futbolkalar</g:product_type>
    </item>
  </channel>
</rss>`;

/** Meta katalog feed (TZ 7.3). Ochiq: Commerce Manager har soatda o'zi oladi */
@ApiTags('Meta · Katalog feed')
@Controller('feeds')
export class FeedsController {
  constructor(private readonly feeds: MetaFeedService) {}

  @Get('meta.xml')
  @ApiProduces('application/xml')
  @ApiOperation({
    summary: 'Meta katalog (RSS 2.0, g: maydonlari)',
    description:
      "Nashr etilgan va saytda ko'rinadigan mahsulotlar: `g:id` (= Pixel `content_ids`), nom, tavsif (oddiy matn), mavjudlik, narx, chegirmali narx " +
      "va muddati (+05:00), havola, rasmlar (JPEG/PNG, kamida 500 px yoki OG 1200×630), brend, kategoriya. `?lang=ru` — ruscha nom, tavsif va /ru/ havola. " +
      'Keshlanadi (10 daqiqa), `ETag` bilan (304). Yangisini yasab bo‘lmasa — oxirgi tayyor nusxa (`X-Feed-Stale: 1`), admin panelda ogohlantirish.',
  })
  @ApiOkResponse({ description: 'XML', content: { 'application/xml': { example: sample } } })
  @ApiResponse({ status: HttpStatus.NOT_MODIFIED, description: '`If-None-Match` mos — o‘zgarmagan' })
  @ApiServiceUnavailableResponse({
    example: errorExample(HttpStatus.SERVICE_UNAVAILABLE, '/feeds/meta.xml', undefined, 'FEED_UNAVAILABLE', "Katalog vaqtincha tayyorlanmadi — keyinroq qayta urinib ko'ring"),
  })
  async meta(@Query({ schema: feedQuerySchema }) query: FeedQuery, @Req() req: Request, @Res() res: Response) {
    const { feed, stale } = await this.feeds.feed(query.lang);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', `public, max-age=${this.feeds.cacheSeconds}`);
    res.setHeader('ETag', feed.etag);
    res.setHeader('Last-Modified', feed.generatedAt.toUTCString());
    if (stale) res.setHeader('X-Feed-Stale', '1');
    if (req.get('if-none-match') === feed.etag) {
      res.status(HttpStatus.NOT_MODIFIED).end();
      return;
    }
    res.status(HttpStatus.OK).send(feed.xml);
  }
}
