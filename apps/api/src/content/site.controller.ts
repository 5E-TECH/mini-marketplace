import { Controller, Get, Header, HttpStatus, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { langQuerySchema, type LangQuery } from '../products/product.schemas.js';
import { pageSlugSchema } from './pages.schemas.js';
import { SiteService } from './site.service.js';

/** Sayt so'rovlari 60 soniya keshlanadi: admin o'zgarishi 1 daqiqa ichida ko'rinadi */
const CACHE_60 = 'public, max-age=60';
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const delivery = { tashkentCity: 30_000, tashkentRegion: 45_000, otherRegions: null, freeFrom: 500_000, pickupAddress: 'Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1' };
const shop = {
  name: 'Tarvuz market',
  phone: '+998712000000',
  telegram: 'tarvuz_market',
  instagram: 'tarvuz.market',
  facebook: null,
  youtube: null,
  tiktok: null,
  address: 'Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1',
  workingHours: 'Har kuni 9:00–21:00',
};

@ApiTags('Sayt · Sahifalar va sozlamalar')
@Controller('site')
export class SiteController {
  constructor(private readonly site: SiteService) {}

  @Get('config')
  @Header('Cache-Control', CACHE_60)
  @ApiOperation({
    summary: 'Sarlavha va footer uchun: kontaktlar, eʼlon satri, footer sahifalari, tillar, yetkazish narxlari, Meta Pixel, bosh sahifa SEO',
    description: '`seo` — bosh sahifaning Google sarlavhasi va tavsifi (ruschasi boʻsh boʻlsa — oʻzbekchasi); `null` — saytdagi standart matn.',
  })
  @ApiOkResponse({
    example: {
      shop,
      announcement: { text: 'Kuzgi aksiya: tanlangan kiyimlarga −20%', path: '/promotions' },
      footerPages: [
        { slug: 'biz-haqimizda', title: 'Biz haqimizda' },
        { slug: 'yetkazib-berish-va-tolov', title: 'Yetkazib berish va toʻlov' },
      ],
      languages: { default: 'uz', available: ['uz', 'ru'] },
      delivery,
      meta: { pixelId: '123456789012345', domainVerification: null },
      seo: { title: 'Tarvuz market — atirlar va intim mahsulotlar', description: null },
    },
  })
  config(@Query({ schema: langQuerySchema }) query: LangQuery) {
    return this.site.config(query.lang);
  }

  @Get('home')
  @Header('Cache-Control', CACHE_60)
  @ApiOperation({
    summary: 'Bosh sahifa: bloklar tartibi va faol bannerlar',
    description:
      '`blocks` — koʻrinadiganlari admin tartibida. `banners` — hozir muddati ichidagi va yoqilganlari, slayder tartibida (ustma-ust boʻlsa — hammasi); ' +
      'boʻlmasa boʻsh roʻyxat. `path` — til prefiksisiz yoʻl (`/promotions?promotion=1`, `/catalog/kiyim`, `/product/…`) yoki https:// havola.',
  })
  @ApiOkResponse({
    example: {
      blocks: [
        { type: 'BANNERS', title: null },
        { type: 'PROMOTIONS', title: 'Aksiyalar' },
        { type: 'CATEGORIES', title: 'Kategoriyalar' },
      ],
      banners: [
        {
          id: 3,
          title: 'Tanlangan mahsulotlarga −30% gacha',
          buttonText: 'Aksiyani koʻrish',
          backgroundColor: '#1F3A2E',
          path: '/promotions?promotion=1',
          image: {
            desktop: { url: 'http://localhost:9100/nafis-media/media/2026/12/…/original.jpg', width: 1440, height: 560, sources: [{ type: 'image/avif', srcset: '… 400w, … 800w' }], alt: 'Tanlangan mahsulotlarga −30% gacha' },
            mobile: null,
          },
          endsAt: '2026-11-30T18:59:00.000Z',
        },
      ],
    },
  })
  home(@Query({ schema: langQuerySchema }) query: LangQuery) {
    return this.site.home(query.lang);
  }

  @Get('pages/:slug')
  @Header('Cache-Control', CACHE_60)
  @ApiOperation({
    summary: 'Statik sahifa',
    description:
      "Faqat nashr etilgani; qoralama — 404. Ruscha matn boʻlmasa — oʻzbekcha (`fallback: true`, `locale: 'uz'`). " +
      "«yetkazib-berish-va-tolov» — `delivery` (narxlar jadvali, sozlamalardan), «aloqa» — `contacts` bilan.",
  })
  @ApiOkResponse({
    example: {
      slug: 'yetkazib-berish-va-tolov',
      title: 'Yetkazib berish va toʻlov',
      content: doc('Toshkent boʻylab 1 kunda…'),
      locale: 'uz',
      fallback: false,
      seo: { title: 'Yetkazib berish va toʻlov', description: null },
      updatedAt: '2026-11-20T05:05:00.000Z',
      delivery,
    },
  })
  @ApiNotFoundResponse({ example: errorExample(HttpStatus.NOT_FOUND, '/site/pages/yoq', undefined, ErrorCode.NotFound, 'Sahifa topilmadi') })
  page(@Param('slug', { schema: pageSlugSchema }) slug: string, @Query({ schema: langQuerySchema }) query: LangQuery) {
    return this.site.page(slug, query.lang);
  }
}
