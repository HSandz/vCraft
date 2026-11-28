import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { FulfillmentService } from '../orders/fulfillment.service.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { QuotationsModule } from '../quotations/quotations.module.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { ShipmentsController } from './shipments.controller.js';
import { ShipmentsService } from './shipments.service.js';

@Module({
  imports: [MediaModule, PaymentsModule, QuotationsModule, ReviewsModule],
  controllers: [ShipmentsController],
  providers: [ShipmentsService, FulfillmentService],
  exports: [ShipmentsService, FulfillmentService],
})
export class LogisticsModule {}
