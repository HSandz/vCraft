import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../auth/account.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { Batch } from '../traceability/traceability.entities.js';
import { Bid, QuotationRequest } from '../quotations/quotation.entities.js';
import { QuotationsModule } from '../quotations/quotations.module.js';
import {
  Allocation,
  AllocationBatch,
  AllocationNote,
  Order,
  PlanLine,
  SupplyPlan,
} from './order.entities.js';
import { OrdersService } from './orders.service.js';
import {
  AdminOrdersController,
  ArtisanAllocationsController,
  BuyerOrdersController,
  OrdersController,
  PlansController,
} from './orders.controller.js';

@Module({
  imports: [
    QuotationsModule,
    TypeOrmModule.forFeature([
      QuotationRequest,
      Bid,
      SupplyPlan,
      PlanLine,
      Order,
      Allocation,
      AllocationNote,
      AllocationBatch,
      ArtisanProfile,
      Account,
      FlowerCategory,
      Batch,
      Product,
    ]),
  ],
  providers: [OrdersService],
  controllers: [
    BuyerOrdersController,
    OrdersController,
    PlansController,
    ArtisanAllocationsController,
    AdminOrdersController,
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
