import { Controller, Get, HttpStatus, Param, Query, Req, Res } from '@nestjs/common';
import { ApiMovedPermanentlyResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { slugParamSchema } from '../products/product.schemas.js';
import { CategoriesService } from './categories.service.js';
import { publicCategoryQuerySchema, publicTreeSchema } from './category.schemas.js';
import type { PublicCategoryQuery, PublicTreeQuery } from './category.schemas.js';

/** Sayt menyusi va kategoriya sahifasi. */
@ApiTags('Sayt · Katalog')
@Controller('catalog/categories')
export class CatalogCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiOperation({
    summary: 'Menyu daraxti: koʻrinadigan kategoriyalar, tartib boʻyicha, mahsulotlar soni bilan',
    description: 'Soni — nashr etilgan mahsulotlar (ota — oʻzi va bolalari). Boʻsh kategoriya menyuda koʻrinmaydi (`includeEmpty=true` — hammasi). `showOnHome` — bosh sahifadagi qator uchun.',
  })
  @ApiOkResponse({
    example: {
      items: [
        {
          slug: 'kiyim',
          name: 'Kiyim',
          icon: null,
          showOnHome: true,
          count: 28,
          children: [{ slug: 'futbolkalar', name: 'Futbolkalar', icon: null, count: 8 }],
        },
      ],
    },
  })
  tree(@Query({ schema: publicTreeSchema }) query: PublicTreeQuery) {
    return this.categories.publicTree(query.lang, query.includeEmpty);
  }

  @Get(':slug')
  @ApiOperation({
    summary: 'Kategoriya sahifasi: nom, non ushoqlari, bola kategoriyalar, SEO. Eski havola → 301; yashirilgan → 404',
    description: '`seo.title` — admin kiritgan sarlavha, boʻlmasa kategoriya nomi; `seo.description` — admin kiritgan tavsif yoki `null` (saytdagi umumiy matn).',
  })
  @ApiOkResponse({
    example: {
      slug: 'kiyim',
      name: 'Kiyim',
      parent: null,
      breadcrumbs: [{ slug: 'kiyim', name: 'Kiyim' }],
      count: 28,
      children: [{ slug: 'futbolkalar', name: 'Futbolkalar', count: 8 }],
      seo: { title: 'Erkak va ayollar kiyimi', description: null },
    },
  })
  @ApiMovedPermanentlyResponse({ example: { statusCode: 301, code: 'MOVED_PERMANENTLY', slug: 'ustki-kiyim', location: '/catalog/categories/ustki-kiyim?lang=uz' } })
  @ApiNotFoundResponse({ example: errorExample(HttpStatus.NOT_FOUND, '/catalog/categories/yoq', undefined, ErrorCode.NotFound, 'Kategoriya topilmadi') })
  async get(
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Query({ schema: publicCategoryQuerySchema }) query: PublicCategoryQuery,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.categories.publicBySlug(slug, query.lang);
    if ('found' in result) return result.found;

    const search = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    const location = `/catalog/categories/${encodeURIComponent(result.movedTo)}${search}`;
    res.status(HttpStatus.MOVED_PERMANENTLY).setHeader('Location', location);
    return { statusCode: HttpStatus.MOVED_PERMANENTLY, code: 'MOVED_PERMANENTLY', slug: result.movedTo, location };
  }
}
