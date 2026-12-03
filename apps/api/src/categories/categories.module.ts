import { Module } from '@nestjs/common';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { AdminCategoriesController } from './admin-categories.controller.js';
import { CatalogCategoriesController } from './catalog-categories.controller.js';
import { CategoriesService } from './categories.service.js';

@Module({
  imports: [PromotionsModule],
  controllers: [AdminCategoriesController, CatalogCategoriesController],
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
