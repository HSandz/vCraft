import { TourismSettlementModule } from '../tourism/tourism-settlement.module.js';
import { RetailSettlementModule } from '../retail/retail-settlement.module.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MediaModule } from '../media/media.module.js';
import { QuotationsModule } from '../quotations/quotations.module.js';
import { EscrowService } from './escrow.service.js';
import { InvoicesService } from './invoices.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PayoutsService } from './payouts.service.js';

@Module({
  imports: [
    RetailSettlementModule,
    TourismSettlementModule,
    AuthModule,
    MediaModule,
    QuotationsModule,
  ],
  controllers: [PaymentsController],
  providers: [EscrowService, InvoicesService, PaymentsService, PayoutsService],
  exports: [PaymentsService, EscrowService, InvoicesService],
})
export class PaymentsModule {}
