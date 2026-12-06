import { Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.module.js';
import { PopularQueriesService } from './popular-queries.service.js';
import { ProductSearchService } from './product-search.service.js';
import { SearchController } from './search.controller.js';

/** Sayt qidiruvi va takliflar (BE-15) */
@Module({
  imports: [ProductsModule],
  controllers: [SearchController],
  providers: [ProductSearchService, PopularQueriesService],
  exports: [ProductSearchService, PopularQueriesService],
})
export class SearchModule {}
