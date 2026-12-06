import { Body, Controller, Get, HttpStatus, Put } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { HomeBlocksService, homeBlocksSchema, type HomeBlocksBody } from './home-blocks.js';

const PATH = '/admin/home-blocks';
const example = {
  items: [
    { type: 'BANNERS', label: 'Slayder (bannerlar)', isVisible: true, titleUz: null, titleRu: null },
    { type: 'PROMOTIONS', label: 'Aksiyalar', isVisible: true, titleUz: 'Aksiyalar', titleRu: 'Акции' },
    { type: 'CATEGORIES', label: 'Kategoriyalar', isVisible: true, titleUz: 'Kategoriyalar', titleRu: 'Категории' },
    { type: 'NEW_PRODUCTS', label: 'Yangi mahsulotlar', isVisible: false, titleUz: 'Yangi', titleRu: 'Новинки' },
    { type: 'HIT_PRODUCTS', label: 'Xit mahsulotlar', isVisible: true, titleUz: 'Xit', titleRu: 'Хиты продаж' },
  ],
};

/** Bosh sahifa bloklari tartibi. Faqat Administrator. */
@ApiTags('Admin · Bannerlar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, PATH, undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Menejer', example: errorExample(HttpStatus.FORBIDDEN, PATH, undefined, ErrorCode.Forbidden, "Bu bo'lim uchun ruxsat yo'q") })
@Controller('admin/home-blocks')
export class AdminHomeController {
  constructor(private readonly blocks: HomeBlocksService) {}

  @Get()
  @ApiOperation({ summary: 'Bosh sahifa bloklari (tartibda)' })
  @ApiOkResponse({ example })
  list() {
    return this.blocks.list();
  }

  @Put()
  @ApiOperation({ summary: 'Bloklar tartibi va ko‘rinishi', description: "Hamma 5 blok yangi tartibda; `isVisible: false` — saytda ko'rinmaydi. Saytda 1 daqiqa ichida." })
  @ApiOkResponse({ example })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'blocks', message: "Hamma 5 ta blok bo'lishi kerak" }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  replace(@Body({ schema: homeBlocksSchema }) body: HomeBlocksBody) {
    return this.blocks.replace(body);
  }
}
