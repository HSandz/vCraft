import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Batch } from '../traceability/traceability.entities.js';
import { NewsPost } from '../community/news.entity.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { FlowerCategory, Product, ProductVariant } from './catalog.entities.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { CatalogService } from './catalog.service.js';
import { CatalogCategoriesService } from './catalog-categories.service.js';
import { CatalogPublicService } from './catalog-public.service.js';
import { CatalogHomeService } from './catalog-home.service.js';
import { CatalogHomeSectionsService } from './catalog-home-sections.service.js';
import { FarmProductService } from './farm-products.service.js';
import { ProductVariantService } from './product-variants.service.js';

import {
  CatalogPublicController,
  CategoriesAdminController,
  MyProductsController,
} from './catalog.controller.js';

@Module({
  imports: [
    ReviewsModule,
    TypeOrmModule.forFeature([
      Product,
      ProductVariant,
      FlowerCategory,
      ArtisanProfile,
      Batch,
      NewsPost,
      QuotationRequest,
    ]),
  ],
  providers: [
    CatalogCategoriesService,
    CatalogPublicService,
    CatalogHomeSectionsService,
    CatalogHomeService,
    FarmProductService,
    ProductVariantService,
    CatalogService,
  ],
  controllers: [CatalogPublicController, MyProductsController, CategoriesAdminController],
  exports: [CatalogService, TypeOrmModule],
})
export class CatalogModule {}
