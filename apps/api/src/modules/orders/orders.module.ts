import { SelfSplitService } from './self-split.service.js';
import { LogisticsModule } from '../logistics/logistics.module.js';
import { SupplyPlanService } from './supply-plan.service.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../auth/account.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FarmStaff } from '../artisans/farm-staff.entity.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { Batch } from '../traceability/traceability.entities.js';
import { Bid, QuotationRequest } from '../quotations/quotation.entities.js';
import { QuotationsModule } from '../quotations/quotations.module.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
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
import { OrderAcceptanceService } from './order-acceptance.service.js';
import { AllocationProgressService } from './allocation-progress.service.js';
import { OrderCancellationService } from './order-cancellation.service.js';
import { OrderQueryService } from './order-query.service.js';
import { ArtisanWorkService } from './artisan-work.service.js';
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
    PaymentsModule,
    LogisticsModule,
    ReviewsModule,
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
      FarmStaff,
      Account,
      FlowerCategory,
      Batch,
      Product,
    ]),
  ],
  providers: [
    SelfSplitService,
    SupplyPlanService,
    OrderQueryService,
    ArtisanWorkService,
    OrderAcceptanceService,
    AllocationProgressService,
    OrderCancellationService,
    OrdersService,
    ComplaintsService,
    ReallocationsService,
  ],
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
  exports: [OrdersService, ReallocationsService],
})
export class OrdersModule {}
