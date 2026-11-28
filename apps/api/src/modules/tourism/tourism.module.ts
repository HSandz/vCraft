import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MediaModule } from '../media/media.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { TourismController } from './tourism.controller.js';
import { TourismService } from './tourism.service.js';
import { TourismSettlementModule } from './tourism-settlement.module.js';

@Module({
  imports: [AuthModule, MediaModule, PaymentsModule, TourismSettlementModule],
  controllers: [TourismController],
  providers: [TourismService],
  exports: [TourismService],
})
export class TourismModule {}
