import { Body, Controller, Get, HttpStatus, Param, Patch } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { sectionParamSchema, type SettingSection, SETTING_SECTIONS } from './settings.schemas.js';
import { SettingsService } from './settings.service.js';

const PATH = '/admin/settings';

const allExample = {
  shop: {
    name: 'Tarvuz market',
    phone: '+998712000000',
    telegram: 'tarvuz_market',
    instagram: 'tarvuz.market',
    facebook: null,
    youtube: null,
    tiktok: null,
    address: { uz: 'Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1', ru: 'Ташкент, Чиланзарский район, ул. Бунёдкор, 1' },
    workingHours: { uz: 'Har kuni 9:00–21:00', ru: 'Ежедневно 9:00–21:00' },
  },
  delivery: { tashkentCity: 30_000, tashkentRegion: 45_000, otherRegions: null, freeFrom: 500_000, pickupAddress: { uz: 'Toshkent, Chilonzor 1', ru: null } },
  deliveryTerms: { uz: { type: 'doc', content: [] }, ru: null },
  announcement: { enabled: true, textUz: 'Kuzgi aksiya: −20%', textRu: 'Осенняя акция: −20%', path: '/promotions' },
  meta: { pixelId: '123456789012345', domainVerification: null, testEventCode: null, capiToken: { set: true, hint: '…Zx9Q', unreadable: false } },
  languages: { ruEnabled: true },
  inventory: { lowStockThreshold: 3 },
  orderPage: { benefits: [{ titleUz: 'Koʻrib, keyin toʻlaysiz', textUz: 'Toʻlov qoʻlingizga yetganda' }], faq: [] },
  seo: { seoTitleUz: 'Tarvuz market — atirlar va intim mahsulotlar', seoTitleRu: null, seoDescriptionUz: null, seoDescriptionRu: null },
};

/** Sozlamalar. `@Roles` yo'q — faqat Administrator (Menejerga 403). Telegram — `/admin/settings/telegram`. */
@ApiTags('Admin · Sozlamalar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, PATH, undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Menejer', example: errorExample(HttpStatus.FORBIDDEN, `${PATH}/delivery`, undefined, ErrorCode.Forbidden, 'Bu boʻlim uchun ruxsat yoʻq') })
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Hamma sozlamalar', description: "Meta CAPI tokeni qaytmaydi — faqat `capiToken.set` va oxirgi 4 belgi (`hint`)." })
  @ApiOkResponse({ example: allExample })
  all() {
    return this.settings.all();
  }

  @Get(':section')
  @ApiOperation({ summary: 'Bitta boʻlim' })
  @ApiParam({ name: 'section', enum: Object.keys(SETTING_SECTIONS) })
  @ApiOkResponse({ example: allExample.delivery })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, `${PATH}/yoq`, [{ field: 'section', message: 'Boʻlim: shop, delivery, deliveryTerms, announcement, meta, languages, inventory, orderPage, seo (Telegram — /admin/settings/telegram)' }], ErrorCode.Validation, 'Maʼlumotlar notoʻgʻri toʻldirilgan'),
  })
  get(@Param('section', { schema: sectionParamSchema }) section: SettingSection) {
    return this.settings.get(section);
  }

  @Patch(':section')
  @ApiOperation({
    summary: 'Boʻlimni oʻzgartirish',
    description:
      'Faqat yuborilgan maydonlar oʻzgaradi. Saytda 1 daqiqa ichida koʻrinadi (sayt soʻrovlari 60 soniya keshlanadi). ' +
      '`meta.capiToken` — bazada shifrlanadi, `null` — oʻchirish. Narx `null` — «Menejer bilan kelishiladi». Havolalar faqat https:// yoki /.',
  })
  @ApiParam({ name: 'section', enum: Object.keys(SETTING_SECTIONS) })
  @ApiBody({
    schema: { type: 'object' },
    examples: {
      delivery: { summary: 'Yetkazish narxi', value: { tashkentCity: 35_000, freeFrom: 600_000 } },
      meta: { summary: 'Meta', value: { pixelId: '123456789012345', capiToken: 'EAAG…' } },
      announcement: { summary: 'Eʼlon satri', value: { enabled: true, textUz: 'Qora juma: −25%', path: '/promotions' } },
      seo: { summary: 'Bosh sahifa: Google sarlavhasi', value: { seoTitleUz: 'Tarvuz market — atirlar va intim mahsulotlar', seoTitleRu: '' } },
    },
  })
  @ApiOkResponse({ example: allExample.delivery })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, `${PATH}/announcement`, [{ field: 'path', message: 'Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)' }], ErrorCode.Validation, 'Maʼlumotlar notoʻgʻri toʻldirilgan'),
  })
  update(@Param('section', { schema: sectionParamSchema }) section: SettingSection, @Body() body: unknown) {
    return this.settings.update(section, body ?? {});
  }
}
