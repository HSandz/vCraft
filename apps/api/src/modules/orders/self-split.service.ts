import { Injectable } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { conflict, invalid } from '../../common/http.js';
import { activeFarmSql } from '../artisans/farm-access.js';
import type { Allocation } from './order.entities.js';
import { Bid, Invitation, type QuotationRequest } from '../quotations/quotation.entities.js';
import { listBidLines, listRfqLines } from '../quotations/rfq-lines.js';
import type { AcceptSplitDto } from './self-split.dto.js';
import { lockBatchesOrdered, applyBatchLinks } from './batch-capacity.js';

type AllocatedLines = NonNullable<NonNullable<Allocation['contractSnapshot']>['lines']>;
export interface AcceptedLine {
  bid: Bid;
  quantity: number;
  breakdown?: AllocatedLines;
  valuationVnd?: bigint;
}

@Injectable()
export class SelfSplitService {
  constructor(private readonly clock: Clock) {}

  /** Được gọi trong RequestLocker, trước khi ghi chứng từ và phân bổ. */
  async prepare(
    manager: EntityManager,
    request: QuotationRequest,
    dto: AcceptSplitDto,
  ): Promise<AcceptedLine[]> {
    const requested = await listRfqLines(manager, request.id);
    const ids = [...new Set(dto.allocations.map((line) => line.bidId))];
    const bids = await manager.findBy(Bid, { requestId: request.id, id: In(ids) });
    const lines = await listBidLines(manager, ids);
    const invitation = await manager.findBy(Invitation, { requestId: request.id });
    const activeFarms = await manager.query<{ id: string }[]>(
      `SELECT f.id FROM artisan_profiles f JOIN accounts a ON a.id = f."accountId"
       WHERE f.id = ANY($1::uuid[]) AND ${activeFarmSql('f', 'a')} AND f."publicReady"
         AND f."accountId" <> $2
         AND NOT EXISTS (SELECT 1 FROM farm_staff fs WHERE fs."artisanId" = f.id
              AND fs."accountId" = $2 AND fs."revokedAt" IS NULL)`,
      [bids.map((bid) => bid.artisanId), request.buyerId],
    );
    const selected = new Map<
      string,
      AcceptedLine & { breakdown: AllocatedLines; valuationVnd: bigint }
    >();
    const quantities = new Map<string, number>();
    const entries = new Set<string>();
    for (const item of dto.allocations) {
      const bid = bids.find((entry) => entry.id === item.bidId);
      const quote = lines.find(
        (entry) => entry.bidId === item.bidId && entry.rfqLineItemId === item.rfqLineItemId,
      );
      const asked = requested.find((entry) => entry.id === item.rfqLineItemId);
      if (
        !bid ||
        bid.version !== item.bidVersion ||
        bid.status !== 'submitted' ||
        bid.validUntil < vnDate(this.clock.now()) ||
        !invitation.some((entry) => entry.artisanId === bid.artisanId && !entry.declinedAt) ||
        !activeFarms.some((farm) => farm.id === bid.artisanId)
      )
        throw conflict('Một chào giá đã thay đổi hoặc hết hiệu lực.', 'BID_CHANGED');
      const key = item.bidId + ':' + item.rfqLineItemId;
      const total = (quantities.get(item.rfqLineItemId) ?? 0) + item.quantity;
      if (
        !quote ||
        !asked ||
        entries.has(key) ||
        item.quantity > quote.maxQuantity ||
        total > asked.quantity
      )
        throw invalid({ allocations: ['Số lượng chia vượt yêu cầu, vượt mức chào hoặc bị lặp.'] });
      entries.add(key);
      quantities.set(asked.id, total);
      const part = selected.get(bid.id) ?? { bid, quantity: 0, breakdown: [], valuationVnd: 0n };
      part.quantity += item.quantity;
      part.valuationVnd += BigInt(item.quantity) * BigInt(quote.unitPrice);
      part.breakdown.push({
        rfqLineItemId: asked.id,
        title: asked.title,
        unit: asked.unit,
        productId: asked.productId ?? null,
        variantId: asked.variantId ?? null,
        quantity: item.quantity,
        unitPriceVnd: quote.unitPrice,
        batchId: quote.batchId ?? null,
      });
      selected.set(bid.id, part);
    }
    if (
      requested.some((line) => (quantities.get(line.id) ?? 0) < line.quantity) &&
      !dto.confirmPartial
    )
      throw invalid({ confirmPartial: ['Hãy xác nhận nếu chấp nhận số lượng ít hơn yêu cầu.'] });
    return [...selected.values()];
  }

  async reserve(manager: EntityManager, selections: AcceptedLine[], allocations: Allocation[]) {
    const ids = selections.flatMap(
      (part) => part.breakdown?.flatMap((line) => (line.batchId ? [line.batchId] : [])) ?? [],
    );
    await lockBatchesOrdered(manager, ids);
    for (const allocation of allocations) {
      const selection = selections.find((part) => part.bid.id === allocation.bidId);
      const quantities = new Map<string, number>();
      for (const line of selection?.breakdown ?? []) {
        if (line.batchId)
          quantities.set(line.batchId, (quantities.get(line.batchId) ?? 0) + line.quantity);
      }
      if (quantities.size)
        await applyBatchLinks(
          manager,
          allocation,
          allocation.artisanId,
          [...quantities].map(([batchId, allocatedQty]) => ({ batchId, allocatedQty })),
        );
    }
  }
}
