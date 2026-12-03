import { Module } from '@nestjs/common';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { AdminProductsController } from './admin-products.controller.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { ProductsService } from './products.service.js';

@Module({
  imports: [PromotionsModule],
  controllers: [AdminProductsController, CatalogController],
  providers: [ProductsService, CatalogService],
  exports: [ProductsService, CatalogService],
})
export class ProductsModule {}
