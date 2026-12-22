import { AuthModule } from '../auth/auth.module.js';
import { RetailDisputesController } from './retail-disputes.controller.js';
import { RetailDisputeService } from './retail-disputes.service.js';
import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { CartModule } from './cart.module.js';
import { RetailSettlementModule } from './retail-settlement.module.js';
import { RetailAdminController } from './retail-admin.controller.js';
import { RetailAdminService } from './retail-admin.service.js';
import { RetailController } from './retail.controller.js';
import { RetailService } from './retail.service.js';

@Module({
  imports: [AuthModule, CartModule, PaymentsModule, ReviewsModule, RetailSettlementModule],
  controllers: [RetailAdminController, RetailController, RetailDisputesController],
  providers: [RetailAdminService, RetailService, RetailDisputeService],
  exports: [RetailService, RetailDisputeService],
})
export class RetailModule {}
