import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { Account } from '../auth/account.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { Order, SupplyPlan } from '../orders/order.entities.js';
import { Bid, Invitation, QuotationRequest } from './quotation.entities.js';
import { RequestLocker } from './request-locker.js';
import { QuotationsService } from './quotations.service.js';
import {
  AdminRequestsController,
  ArtisanRequestsController,
  BuyerRequestsController,
} from './quotations.controller.js';

@Module({
  imports: [
    AuthModule,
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
  providers: [RequestLocker, QuotationsService],
  controllers: [BuyerRequestsController, ArtisanRequestsController, AdminRequestsController],
  exports: [RequestLocker, TypeOrmModule],
})
export class QuotationsModule {}
