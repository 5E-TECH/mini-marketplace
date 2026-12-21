import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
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
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { CategoriesService, CategoryErrorCode } from './categories.service.js';
import { categoryIdSchema, createCategorySchema, deleteCategoryQuerySchema, reorderSchema, updateCategorySchema } from './category.schemas.js';
import type { CreateCategoryBody, DeleteCategoryQuery, ReorderBody, UpdateCategoryBody } from './category.schemas.js';

const child = {
  id: 6,
  parentId: 1,
  slug: 'futbolkalar',
  nameUz: 'Futbolkalar',
  nameRu: 'Футболки',
  position: 0,
  isVisible: true,
  showOnHome: true,
  searchKeywords: 'майка, tshirt',
  seoTitleUz: null,
  seoTitleRu: null,
  seoDescriptionUz: null,
  seoDescriptionRu: null,
  icon: null,
  oldSlugs: [],
  productCount: 8,
  publishedCount: 7,
  banners: [],
  children: [],
};
const category = { ...child, id: 1, parentId: null, slug: 'kiyim', nameUz: 'Kiyim', nameRu: 'Одежда', productCount: 28, publishedCount: 25, children: [child] };
const forbidden = errorExample(HttpStatus.FORBIDDEN, '/admin/categories', undefined, ErrorCode.Forbidden, 'Bu boʻlim uchun ruxsat yoʻq');
const notFound = errorExample(HttpStatus.NOT_FOUND, '/admin/categories/99', undefined, ErrorCode.NotFound, 'Kategoriya topilmadi');

/** Kategoriyalar: o'qish — Administrator va Menejer (mahsulot formasi uchun), o'zgartirish — faqat Administrator. */
@ApiTags('Admin · Kategoriyalar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/categories', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @Roles(AdminRole.ADMIN, AdminRole.MANAGER)
  @ApiOperation({ summary: 'Daraxt: tartib boʻyicha, mahsulotlar soni bilan (ota — bolalari bilan birga)' })
  @ApiOkResponse({ example: { items: [category], totals: { parents: 5, children: 10 } } })
  tree() {
    return this.categories.adminTree();
  }

  @Post()
  @ApiOperation({ summary: 'Kategoriya qoʻshish (havola boʻsh boʻlsa nomdan; tartibda oxiriga)' })
  @ApiCreatedResponse({ example: { ...child, id: 16 } })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/categories', [{ field: 'parentId', message: 'Faqat asosiy kategoriya ota boʻla oladi' }], CategoryErrorCode.InvalidParent, 'Kategoriya faqat 2 darajali: ichki kategoriyaga bola qoʻshib boʻlmaydi'),
  })
  @ApiConflictResponse({
    example: errorExample(HttpStatus.CONFLICT, '/admin/categories', [{ field: 'slug', message: 'Bu havola boshqa kategoriyada bor' }], CategoryErrorCode.SlugTaken, 'Bu havola band'),
  })
  @ApiForbiddenResponse({ description: 'Menejer', example: forbidden })
  create(@Body({ schema: createCategorySchema }) body: CreateCategoryBody) {
    return this.categories.create(body);
  }

  @Put('order')
  @ApiOperation({ summary: 'Sudrab tartiblash: bitta ota ichidagi hamma kategoriyalar yangi tartibda (`parentId: null` — asosiylar)' })
  @ApiOkResponse({ example: { parentId: 1, ids: [7, 6, 8] } })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/categories/order', [{ field: 'ids', message: 'Shu darajadagi hamma kategoriyalar bir martadan koʻrsatilishi kerak' }], ErrorCode.Validation, 'Maʼlumotlar notoʻgʻri toʻldirilgan'),
  })
  @ApiForbiddenResponse({ description: 'Menejer', example: forbidden })
  reorder(@Body({ schema: reorderSchema }) body: ReorderBody) {
    return this.categories.reorder(body);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Tahrirlash: nom, havola, ota (boshqa otaga koʻchirish), ikonka, koʻrinish, qidiruv soʻzlari, SEO',
    description:
      'Havola oʻzgarsa eskisi saytda 301 bilan yangisiga olib boradi. Ichida bola bor kategoriyani bola qilib boʻlmaydi. ' +
      '`searchKeywords` — saytda koʻrinmaydi, qidiruvda nomdek ishlaydi (soʻz boshi boʻyicha). Matnlar: boʻsh — `null`.',
  })
  @ApiOkResponse({ example: { ...child, slug: 'futbolka-va-maykalar' } })
  @ApiNotFoundResponse({ example: notFound })
  @ApiForbiddenResponse({ description: 'Menejer', example: forbidden })
  update(@Param('id', { schema: categoryIdSchema }) id: number, @Body({ schema: updateCategorySchema }) body: UpdateCategoryBody) {
    return this.categories.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Oʻchirish',
    description:
      'Ichida kategoriya boʻlsa — 409. Bosh sahifa banneri unga olib borsa («Kategoriya» yoki «Boshqa havola» /catalog/<havola>) — 409 `CATEGORY_HAS_BANNERS` va bannerlar roʻyxati. ' +
      'Mahsulotlari boʻlsa — `?moveProductsTo=<id>` bilan: mahsulotlar oʻsha kategoriyaga koʻchiriladi.',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description: "Mahsulotlari bor (`CATEGORY_NOT_EMPTY`, `productCount`), ichida kategoriya bor (`CATEGORY_HAS_CHILDREN`) yoki banner olib boradi (`CATEGORY_HAS_BANNERS`, `banners`)",
    example: errorExample(HttpStatus.CONFLICT, '/admin/categories/6', undefined, CategoryErrorCode.NotEmpty, 'Kategoriyada 8 ta mahsulot bor. Oʻchirishdan oldin ularni boshqa kategoriyaga koʻchiring', {
      productCount: 8,
    }),
  })
  @ApiNotFoundResponse({ example: notFound })
  @ApiForbiddenResponse({ description: 'Menejer', example: forbidden })
  async remove(@Param('id', { schema: categoryIdSchema }) id: number, @Query({ schema: deleteCategoryQuerySchema }) query: DeleteCategoryQuery) {
    await this.categories.remove(id, query.moveProductsTo);
  }
}
