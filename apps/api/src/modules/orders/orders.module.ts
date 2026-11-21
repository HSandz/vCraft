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
import { OrderComplaint } from './complaint.entity.js';
import { ComplaintsService } from './complaints.service.js';
import { ReallocationProposal } from './reallocation.entity.js';
import { ReallocationsService } from './reallocations.service.js';
import { OrdersService } from './orders.service.js';
import {
  AdminOrdersController,
  ArtisanAllocationsController,
  ArtisanReallocationsController,
  ArtisanWorkController,
  BuyerOrdersController,
  OrdersController,
  PlansController,
  ReallocationResponseController,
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
      OrderComplaint,
      ReallocationProposal,
      ArtisanProfile,
      Account,
      FlowerCategory,
      Batch,
      Product,
    ]),
  ],
  providers: [OrdersService, ComplaintsService, ReallocationsService],
  controllers: [
    BuyerOrdersController,
    OrdersController,
    PlansController,
    ArtisanAllocationsController,
    ArtisanWorkController,
    AdminOrdersController,
    ReallocationResponseController,
    ArtisanReallocationsController,
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
