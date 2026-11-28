import { Module } from '@nestjs/common';
import { EscrowService } from '../payments/escrow.service.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { TourismSettlementService } from './tourism-settlement.service.js';

@Module({
  imports: [ReviewsModule],
  providers: [TourismSettlementService, EscrowService],
  exports: [TourismSettlementService],
})
export class TourismSettlementModule {}
