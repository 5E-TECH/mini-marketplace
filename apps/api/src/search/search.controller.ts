import { Controller, Get, Header, HttpStatus, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { PopularQueriesService } from './popular-queries.service.js';
import { ProductSearchService } from './product-search.service.js';
import { type PopularQuery, popularQuerySchema, type SearchQuery, searchQuerySchema, type SuggestQuery, suggestQuerySchema } from './search.schemas.js';

const CACHE_60 = 'public, max-age=60';
const card = {
  id: 12,
  slug: 'paxta-futbolka-oversize',
  name: 'Paxta futbolka, oversize',
  price: 239_000,
  salePrice: 189_000,
  discountPercent: 21,
  saleEndsAt: '2026-12-31T18:59:00.000Z',
  availability: { code: 'IN_STOCK', label: 'Sotuvda' },
  isNew: false,
  isHit: true,
  image: { url: 'http://localhost:9100/nafis-media/media/2026/12/…/original.jpg', width: 1600, height: 2000, sources: [], alt: 'Paxta futbolka' },
  category: { slug: 'futbolkalar', name: 'Futbolkalar' },
};

/** Sayt qidiruvi: natijalar, yozish paytidagi takliflar, mashhur so'rovlar. Sanash — `POST /track/search` */
@ApiTags('Sayt · Qidiruv')
@Controller('catalog/search')
export class SearchController {
  constructor(
    private readonly search: ProductSearchService,
    private readonly popular: PopularQueriesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Qidiruv natijalari',
    description:
      "Nom (uz/ru), artikul, brend, mahsulotning qidiruv soʻzlari va kategoriya nomi yoki qidiruv soʻzlari (uz/ru: «kiyim», «одежда», «духи» → kategoriya mahsulotlari) boʻyicha; lotin/kirill («футболка» = «futbolka»), oʻ/o‘/o' va chala soʻz («futbolk») farq qilmaydi, soʻzlar tartibi muhim emas. " +
      'Artikul aynan mos boʻlsa — birinchi. Aniq topilmasa — xato yozilganga yaqinlari (`fuzzy: true`). Qoralama va yashirilgan mahsulotlar chiqmaydi. ' +
      "`facets` — tablar (filtrsiz natijalardagi kategoriyalar va aksiyadagilar soni). Topilmasa — `popularQueries`.",
  })
  @ApiOkResponse({
    example: {
      query: 'futbolka',
      total: 6,
      page: 1,
      pageSize: 24,
      fuzzy: false,
      items: [card],
      facets: { categories: [{ slug: 'futbolkalar', name: 'Futbolkalar', count: 5 }, { slug: 'toplamlar', name: 'Toʻplamlar', count: 1 }], onSale: 2 },
      popularQueries: null,
    },
  })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, '/catalog/search', [{ field: 'sort', message: 'Saralash: relevance, cheap, expensive yoki new' }], ErrorCode.Validation, 'Maʼlumotlar notoʻgʻri toʻldirilgan') })
  @ApiNotFoundResponse({ description: 'Kategoriya yoʻq yoki yashirilgan', example: errorExample(HttpStatus.NOT_FOUND, '/catalog/search', undefined, ErrorCode.NotFound, 'Kategoriya topilmadi') })
  results(@Query({ schema: searchQuerySchema }) query: SearchQuery) {
    return this.search.search(query);
  }

  @Get('suggest')
  @Header('Cache-Control', CACHE_60)
  @ApiOperation({
    summary: 'Yozish paytidagi takliflar',
    description:
      'Guruhlar: soʻrovlar (mashhur), kategoriyalar (ota nomi va mahsulotlar soni), mahsulotlar (rasm, narx, artikul, 6 tagacha). `total` — «Barcha natijalar (N)». ' +
      '`query` — javob qaysi soʻrov uchunligi: tez yozilganda eski javobni tashlab yuborish uchun. Boʻsh soʻrov — faqat mashhur soʻrovlar; 1 harf — mahsulotlarsiz.',
  })
  @ApiOkResponse({
    example: {
      query: 'fut',
      queries: ['futbolka oversize', 'futbolka oq'],
      categories: [{ slug: 'futbolkalar', name: 'Futbolkalar', parent: 'Kiyim', productCount: 8 }],
      products: [{ ...card, sku: 'NF-1042', thumbnailUrl: 'http://localhost:9100/nafis-media/media/2026/12/…/w400.webp' }],
      total: 6,
      fuzzy: false,
    },
  })
  suggest(@Query({ schema: suggestQuerySchema }) query: SuggestQuery) {
    return this.search.suggest(query.q, query.lang);
  }

  @Get('popular')
  @Header('Cache-Control', CACHE_60)
  @ApiOperation({
    summary: 'Mashhur soʻrovlar',
    description:
      'Soʻnggi 30 kundagi qidiruvlar (shu tilda), natija bergan soʻrovlargina. Qidiruvlar hali kam boʻlsa — saytda mahsuloti bor asosiy kategoriyalar nomi bilan toʻldiriladi (qidiruv ularni topadi).',
  })
  @ApiOkResponse({ example: { items: ['futbolka', 'sviter', 'krossovka', 'sumka', 'kurtka'] } })
  async popularQueries(@Query({ schema: popularQuerySchema }) query: PopularQuery) {
    return { items: await this.popular.top(query.lang, query.limit) };
  }
}
