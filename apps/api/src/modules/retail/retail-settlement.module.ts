import { Module } from '@nestjs/common';
import { EscrowService } from '../payments/escrow.service.js';
import { RetailSettlementService } from './retail-settlement.service.js';

@Module({
  providers: [RetailSettlementService, EscrowService],
  exports: [RetailSettlementService],
})
export class RetailSettlementModule {}
