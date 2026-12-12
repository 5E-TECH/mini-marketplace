import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { type AdLinkBody, adLinkIdSchema, type AdLinkListQuery, adLinkListSchema, adLinkSchema } from './ad-links.schemas.js';
import { AdLinksService } from './ad-links.service.js';

const PATH = '/admin/ad-links';
const url = 'https://tarvuz.uz/uz/order/paxta-futbolka-oversize?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content={{ad.name}}';
const body = { target: { type: 'ORDER_PAGE', productId: 12 }, source: 'instagram', campaign: 'Kuzgi aksiya', adName: true };
const readiness = {
  ready: false,
  checks: [
    { code: 'TARGET', ok: true, message: 'Mahsulot sotuvda — 12 dona' },
    { code: 'OPEN_GRAPH', ok: true, message: 'Rasm, nom va narx havolada chiqadi (Open Graph)' },
    { code: 'PIXEL', ok: false, message: 'Conversions API tokeni kiritilmagan (Sozlamalar › Meta)' },
    { code: 'DOMAIN', ok: true, message: 'Domen tasdiqlash kodi kiritilgan (Meta Business Manager)' },
    { code: 'LEGAL', ok: true, message: 'Sahifada aloqa, oferta va maxfiylik siyosati bor' },
  ],
};
const link = {
  id: 4,
  url,
  target: { type: 'ORDER_PAGE', typeLabel: 'Buyurtma sahifasi', name: 'Paxta futbolka, oversize', path: '/order/paxta-futbolka-oversize', exists: true },
  locale: 'uz',
  utm: { source: 'instagram', medium: 'paid_social', campaign: 'kuzgi_aksiya', content: '{{ad.name}}' },
  createdAt: '2026-12-07T06:00:00.000Z',
};
const validation = errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'target.productId', message: 'Mahsulot topilmadi' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan");

/** Reklama havolalari (TZ 7.4). `@Roles` yo'q — faqat Administrator (Menejerga 403) */
@ApiTags('Admin · Reklama havolalari')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, PATH, undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Menejer', example: errorExample(HttpStatus.FORBIDDEN, PATH, undefined, ErrorCode.Forbidden, "Bu bo'lim uchun ruxsat yo'q") })
@Controller('admin/ad-links')
export class AdminAdLinksController {
  constructor(private readonly links: AdLinksService) {}

  @Get()
  @ApiOperation({
    summary: 'Havolalar va natijalar',
    description:
      "`period`: today | 7d | 30d. Bosishlar — saytga shu havola bilan kirishlar (bitta sessiyada kuniga bir marta, botlarsiz). " +
      "Buyurtmalar — UTM (manba, kanal, kampaniya) va mijoz tushgan sahifa mos buyurtmalar; tushum — bekor qilinmaganlari. " +
      'Konversiya = buyurtma / bosish, %; bosish 0 — null («—»).',
  })
  @ApiOkResponse({
    example: {
      period: { key: '7d', from: '2026-12-01', to: '2026-12-07' },
      items: [{ ...link, stats: { clicks: 1240, orders: 41, revenue: 4_080_000, conversion: 3.3 } }],
      totals: { clicks: 1240, orders: 41, revenue: 4_080_000, conversion: 3.3 },
    },
  })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'period', message: 'Davr: today, 7d yoki 30d' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  list(@Query({ schema: adLinkListSchema }) query: AdLinkListQuery) {
    return this.links.list(query);
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Tayyor havola va reklamaga tayyorlik (saqlamaydi)',
    description:
      "Kampaniya nomi xavfsiz ko'rinishga o'tadi (kichik lotin, «_»). Instagram/Facebook → `utm_medium=paid_social`, Telegram → `social` va `utm_content` yo'q. " +
      '`adName: true` — `utm_content={{ad.name}}` aynan shunday (kodlanmagan): Meta e’lon nomini o‘zi qo‘yadi. ' +
      '`readiness.checks` PIXEL — Pixel ID, token (o‘qiladimi) va Conversions API holati: Meta tokenni rad etgan bo‘lsa — `ok: false`.',
  })
  @ApiBody({ schema: { type: 'object' }, examples: { order: { summary: 'Buyurtma sahifasi', value: body }, telegram: { summary: 'Telegram', value: { target: { type: 'PRODUCT_PAGE', productId: 12 }, source: 'telegram', campaign: 'kanal_post' } } } })
  @ApiOkResponse({ example: { url, target: link.target, locale: 'uz', utm: link.utm, readiness } })
  @ApiBadRequestResponse({ example: validation })
  preview(@Body({ schema: adLinkSchema }) input: AdLinkBody) {
    return this.links.preview(input);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Havolani saqlash («Nusxalash va saqlash»)',
    description: "Bir xil havola (sahifa, til, manba, kampaniya, e'lon nomi) ikkinchi marta yaratilmaydi — o'sha qaytadi (`created: false`).",
  })
  @ApiBody({ schema: { type: 'object' }, examples: { order: { summary: 'Buyurtma sahifasi', value: body } } })
  @ApiOkResponse({ example: { ...link, created: true, readiness } })
  @ApiBadRequestResponse({ example: validation })
  create(@Body({ schema: adLinkSchema }) input: AdLinkBody) {
    return this.links.create(input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Havolani o'chirish", description: 'Buyurtmalar va dashboard o‘zgarmaydi (UTM buyurtmada saqlangan).' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ example: errorExample(HttpStatus.NOT_FOUND, `${PATH}/99`, undefined, ErrorCode.NotFound, 'Havola topilmadi') })
  async remove(@Param('id', { schema: adLinkIdSchema }) id: number) {
    await this.links.remove(id);
  }
}
