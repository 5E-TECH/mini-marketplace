import { Controller, Get, HttpStatus, Param, Query, Req, Res } from '@nestjs/common';
import { ApiBadRequestResponse, ApiMovedPermanentlyResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { CatalogService } from './catalog.service.js';
import { catalogQuerySchema, langQuerySchema, similarQuerySchema, slugParamSchema } from './product.schemas.js';
import type { CatalogQuery, LangQuery, SimilarQuery } from './product.schemas.js';

const card = {
  id: 1,
  slug: 'paxta-futbolka-oversize-oq',
  name: 'Paxta futbolka, oversize, oq',
  price: 189_000,
  salePrice: 151_000,
  discountPercent: 20,
  saleEndsAt: '2026-12-18T18:59:00.000Z',
  availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 12 },
  isNew: true,
  isHit: false,
  image: { url: 'https://cdn.tarvuz.uz/products/1/main.jpg', alt: 'Paxta futbolka', width: 1200, height: 1500 },
  category: { slug: 'futbolkalar', name: 'Futbolkalar' },
};

const notFound = errorExample(HttpStatus.NOT_FOUND, '/catalog/products/yoq', undefined, ErrorCode.NotFound, 'Mahsulot topilmadi');

/** Sayt uchun ochiq katalog. Tannarx va ichki maydonlar javobda yo'q. */
@ApiTags('Sayt · Katalog')
@Controller('catalog/products')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @ApiOperation({
    summary: 'Katalog: kategoriya (bolalari bilan), narx oralig‘i, mavjud, aksiyada; saralash: ommabop, arzon, qimmat, yangi',
    description:
      'Arzon/qimmat — chegirmali (saytdagi) narx bo‘yicha. `facets` — filtr oynasi uchun (narx chegaralari va bola kategoriyalar soni). ' +
      '`exclude=12,5,7` — «Yana yuklash»: saytda ko‘rsatilganlar ro‘yxatdan va `total` dan chiqariladi (tartib o‘zgarsa ham tushib qolgan va takror mahsulot bo‘lmaydi).',
  })
  @ApiOkResponse({
    example: {
      items: [card],
      total: 28,
      page: 1,
      pageSize: 24,
      facets: { price: { min: 79_000, max: 689_000 }, categories: [{ slug: 'futbolkalar', name: 'Futbolkalar', count: 8 }] },
    },
  })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/catalog/products?priceFrom=200000&priceTo=100000', [
      { field: 'priceTo', message: "«gacha» narxi «dan» narxidan kichik bo'lmasligi kerak" },
    ], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
  })
  @ApiNotFoundResponse({ description: 'Kategoriya topilmadi' })
  list(@Query({ schema: catalogQuerySchema }) query: CatalogQuery) {
    return this.catalog.list(query);
  }

  @Get(':slug')
  @ApiOperation({
    summary: 'Mahsulot sahifasi',
    description: "Eski havola → 301, `Location` da yangi havola va so'rovdagi query (utm) o'zgarmaydi; javobda `slug`. Qoralama va yashirilgan → 404.",
  })
  @ApiOkResponse({
    example: {
      ...card,
      sku: 'NF-1001',
      brand: 'Tarvuz market',
      shortDescription: 'Tarvuz market · Paxta 100%',
      description: { type: 'doc', content: [] },
      deliveryTerms: { source: 'default', content: { type: 'doc', content: [] } },
      images: [card.image],
      attributes: [{ name: 'Material', value: 'Paxta 100%' }],
      breadcrumbs: [{ slug: 'kiyim', name: 'Kiyim' }, { slug: 'futbolkalar', name: 'Futbolkalar' }],
      promotion: { id: 1, name: 'Kuzgi aksiya', endsAt: '2026-12-18T18:59:00.000Z', showTimer: true },
      seo: { title: 'Paxta futbolka, oversize, oq', description: 'Tarvuz market · Paxta 100%' },
    },
  })
  @ApiMovedPermanentlyResponse({
    description: 'Eski havola',
    example: { statusCode: 301, code: 'MOVED_PERMANENTLY', slug: 'paxta-futbolka-oversize-oq', location: '/catalog/products/paxta-futbolka-oversize-oq?lang=uz&utm_source=instagram' },
  })
  @ApiNotFoundResponse({ example: notFound })
  async get(
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Query({ schema: langQuerySchema }) query: LangQuery,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.catalog.bySlug(slug, query.lang);
    if ('found' in result) return result.found;

    const search = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    const location = `/catalog/products/${encodeURIComponent(result.movedTo)}${search}`;
    res.status(HttpStatus.MOVED_PERMANENTLY).setHeader('Location', location);
    return { statusCode: HttpStatus.MOVED_PERMANENTLY, code: 'MOVED_PERMANENTLY', slug: result.movedTo, location };
  }

  @Get(':slug/similar')
  @ApiOperation({ summary: "O'xshash mahsulotlar: shu kategoriyadan, o'zi va yashirilganlarsiz" })
  @ApiOkResponse({ example: { items: [card] } })
  @ApiNotFoundResponse({ example: notFound })
  similar(@Param('slug', { schema: slugParamSchema }) slug: string, @Query({ schema: similarQuerySchema }) query: SimilarQuery) {
    return this.catalog.similar(slug, query.lang, query.limit);
  }
}
