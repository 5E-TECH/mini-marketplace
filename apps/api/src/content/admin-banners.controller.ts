import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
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
import { bannerIdSchema, bannerOrderSchema, createBannerSchema, updateBannerSchema } from './banners.schemas.js';
import type { BannerOrderBody, CreateBannerBody, UpdateBannerBody } from './banners.schemas.js';
import { BannersService } from './banners.service.js';

const PATH = '/admin/banners';
const image = (id: number, name: string, width: number, height: number) => ({
  mediaId: id,
  url: `http://localhost:9100/nafis-media/media/2026/12/${name}/original.jpg`,
  thumbnailUrl: `http://localhost:9100/nafis-media/media/2026/12/${name}/w400.webp`,
  width,
  height,
  status: 'READY',
});
const bannerExample = {
  id: 3,
  titleUz: 'Tanlangan mahsulotlarga −30% gacha',
  titleRu: 'Скидки до −30% на избранные товары',
  buttonTextUz: 'Aksiyani koʻrish',
  buttonTextRu: 'Смотреть акцию',
  targetType: 'PROMOTION',
  promotionId: 1,
  categoryId: null,
  productId: null,
  url: null,
  target: { type: 'PROMOTION', name: 'Kuzgi aksiya', path: '/promotions?promotion=1' },
  desktopImage: image(41, 'desktop', 1440, 560),
  mobileImage: image(42, 'mobile', 750, 560),
  backgroundColor: '#1F3A2E',
  position: 0,
  isActive: true,
  startsAt: '2026-10-31T19:00:00.000Z',
  endsAt: '2026-11-30T18:59:00.000Z',
  startsAtLocal: '2026-11-01T00:00',
  endsAtLocal: '2026-11-30T23:59',
  state: 'ACTIVE',
  stateLabel: 'Faol',
  warnings: [],
  updatedAt: '2026-11-28T10:00:00.000Z',
};
const validationExample = errorExample(
  HttpStatus.BAD_REQUEST,
  PATH,
  [{ field: 'url', message: 'Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)' }],
  ErrorCode.Validation,
  "Ma'lumotlar noto'g'ri to'ldirilgan",
);
const notFound = errorExample(HttpStatus.NOT_FOUND, `${PATH}/99`, undefined, ErrorCode.NotFound, 'Banner topilmadi');

/** Bosh sahifa slayderi. `@Roles` yo'q — faqat Administrator. Yuqori e'lon satri — `PATCH /admin/settings/announcement`. */
@ApiTags('Admin · Bannerlar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, PATH, undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Menejer', example: errorExample(HttpStatus.FORBIDDEN, PATH, undefined, ErrorCode.Forbidden, "Bu bo'lim uchun ruxsat yo'q") })
@Controller('admin/banners')
export class AdminBannersController {
  constructor(private readonly banners: BannersService) {}

  @Get()
  @ApiOperation({ summary: "Bannerlar (slayder tartibida)", description: '`state`: ACTIVE — saytda; SCHEDULED — boshlanishi kelmagan; ENDED — muddati tugagan; DISABLED — o‘chirilgan.' })
  @ApiOkResponse({ example: { items: [bannerExample] } })
  list() {
    return this.banners.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Banner' })
  @ApiOkResponse({ example: bannerExample })
  @ApiNotFoundResponse({ example: notFound })
  get(@Param('id', { schema: bannerIdSchema }) id: number) {
    return this.banners.get(id);
  }

  @Post()
  @ApiOperation({
    summary: "Banner qo'shish",
    description:
      "Rasm avval `POST /admin/media` bilan yuklanadi (desktop 1440×560, mobil 750×560). Vaqt — Toshkent (`2026-12-31T23:59`), bo'sh — darhol/muddatsiz. " +
      "Saytda muddat bo'yicha o'zi chiqadi va yo'qoladi; slayder oxiriga qo'shiladi.",
  })
  @ApiCreatedResponse({ example: bannerExample })
  @ApiBadRequestResponse({ example: validationExample })
  create(@Body({ schema: createBannerSchema }) body: CreateBannerBody) {
    return this.banners.create(body);
  }

  @Put('order')
  @ApiOperation({ summary: 'Slayder tartibi', description: 'Hamma banner IDlari yangi tartibda (sudrab o‘zgartirish).' })
  @ApiOkResponse({ example: { items: [bannerExample] } })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, `${PATH}/order`, [{ field: 'ids', message: "Hamma bannerlar bir martadan bo'lishi kerak (3 ta)" }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  reorder(@Body({ schema: bannerOrderSchema }) body: BannerOrderBody) {
    return this.banners.reorder(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: "Bannerni o'zgartirish", description: "Faqat yuborilgan maydonlar. Almashtirilgan rasm boshqa joyda ishlatilmasa — o'chiriladi." })
  @ApiOkResponse({ example: bannerExample })
  @ApiBadRequestResponse({ example: validationExample })
  @ApiNotFoundResponse({ example: notFound })
  update(@Param('id', { schema: bannerIdSchema }) id: number, @Body({ schema: updateBannerSchema }) body: UpdateBannerBody) {
    return this.banners.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Bannerni o'chirish", description: "Rasmlari boshqa joyda ishlatilmasa — xotiradan ham o'chadi." })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ example: notFound })
  async remove(@Param('id', { schema: bannerIdSchema }) id: number) {
    await this.banners.remove(id);
  }
}
