import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { LogisticsModule } from '../logistics/logistics.module.js';
import { MediaModule } from '../media/media.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { QuotationsModule } from '../quotations/quotations.module.js';
import { DisputesController } from './disputes.controller.js';
import { DisputesService } from './disputes.service.js';

@Module({
  imports: [AuthModule, LogisticsModule, MediaModule, PaymentsModule, QuotationsModule],
  controllers: [DisputesController],
  providers: [DisputesService],
  exports: [DisputesService],
})
export class DisputesModule {}
