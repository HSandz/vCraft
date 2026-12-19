import { BidRevisionService } from './bid-revision.service.js';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { Account } from '../auth/account.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { Order, SupplyPlan } from '../orders/order.entities.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { Bid, Invitation, QuotationRequest } from './quotation.entities.js';
import { RequestLocker } from './request-locker.js';
import { QuotationsService } from './quotations.service.js';
import { RequestDraftingService } from './request-drafting.service.js';
import { RequestLifecycleService } from './request-lifecycle.service.js';
import { RequestQueryService } from './request-query.service.js';
import { BiddingService } from './bidding.service.js';
import {
  AdminRequestsController,
  ArtisanRequestsController,
  BuyerRequestsController,
} from './quotations.controller.js';

@Module({
  imports: [
    AuthModule,
    ReviewsModule,
    TypeOrmModule.forFeature([
      QuotationRequest,
      Invitation,
      Bid,
      Account,
      ArtisanProfile,
      FlowerCategory,
      Product,
      SupplyPlan,
      Order,
    ]),
  ],
  providers: [
    RequestLocker,
    RequestQueryService,
    RequestDraftingService,
    RequestLifecycleService,
    BiddingService,
    QuotationsService,
    BidRevisionService,
  ],
  controllers: [BuyerRequestsController, ArtisanRequestsController, AdminRequestsController],
  exports: [RequestLocker, TypeOrmModule],
})
export class QuotationsModule {}
