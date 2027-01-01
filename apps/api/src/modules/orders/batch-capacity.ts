import { In } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { conflict, invalid } from '../../common/http.js';
import { Product } from '../catalog/catalog.entities.js';
import { acceptsNewOrders, readyForDelivery } from '../traceability/batch-rules.js';
import { Batch } from '../traceability/traceability.entities.js';
import { RfqLineItem } from '../quotations/quotation-lines.entities.js';
import { Allocation, AllocationBatch, Order } from './order.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { sourceTotals, sourcedLines } from './delivery-items.js';
import { assertHarvest } from './delivery-readiness.js';

export interface BatchLinkRequest {
  batchId: string;
  allocatedQty: number;
}

/** Khóa các dòng lô theo thứ tự `id ASC` để tránh deadlock khi nhiều phần việc tranh cùng một lô. */
export async function lockBatchesOrdered(
  manager: EntityManager,
  batchIds: string[],
): Promise<Map<string, Batch>> {
  const sorted = [...new Set(batchIds)].sort();
  if (sorted.length === 0) return new Map();
  const rows = await manager
    .getRepository(Batch)
    .createQueryBuilder('b')
    .where('b.id IN (:...ids)', { ids: sorted })
    .orderBy('b.id', 'ASC')
    .setLock('pessimistic_write')
    .getMany();
  return new Map(rows.map((b) => [b.id, b]));
}

function assertContractLots(allocation: Allocation, items: BatchLinkRequest[]) {
  const lines = allocation.contractSnapshot?.lines;
  if (!lines) return;
  const required = sourceTotals(allocation);
  if (
    items.length !== required.size ||
    items.some((i) => required.get(i.batchId) !== i.allocatedQty)
  )
    throw conflict(
      'Lô và số lượng phải khớp từng dòng đã được khách chấp nhận.',
      'CONTRACT_BATCH_MISMATCH',
    );
}
async function checkLotUnits(
  manager: EntityManager,
  allocation: Allocation,
  locked: Map<string, Batch>,
  selected: BatchLinkRequest[],
  recordSale = false,
) {
  const lines = sourcedLines(allocation);
  const productIds = new Set([...locked.values()].map((batch) => batch.productId));
  if (recordSale) {
    for (const line of lines) if (!line.batchId && line.productId) productIds.add(line.productId);
  }
  // Hai chuyến có thể xuất từ hai lô cùng sản phẩm. Khóa ghi ngay từ đầu
  // khi cộng số bán để cả hai không cùng nâng khóa đọc lên khóa ghi.
  const products = productIds.size
    ? await manager
        .createQueryBuilder(Product, 'p')
        .select(['p.id', 'p.categoryId', 'p.unit'])
        .where('p.id IN (:...ids)', { ids: [...productIds] })
        .andWhere('p.artisanId = :artisanId', { artisanId: allocation.artisanId })
        .orderBy('p.id', 'ASC')
        .setLock(recordSale ? 'pessimistic_write' : 'pessimistic_read')
        .getMany()
    : [];
  if (!selected.length) return;
  const byId = new Map(products.map((product) => [product.id, product]));
  function matches(batchId: string, categoryId: string | null | undefined, unit: string | null) {
    const batch = locked.get(batchId);
    const product = batch && byId.get(batch.productId);
    return (
      product && product.categoryId === categoryId && (batch.expectedUnit ?? product.unit) === unit
    );
  }
  if (!allocation.contractSnapshot?.lines) {
    const request = await manager
      .createQueryBuilder(QuotationRequest, 'q')
      .innerJoin(Order, 'o', 'o.requestId = q.id')
      .where('o.id = :id', { id: allocation.orderId })
      .getOneOrFail();
    for (const link of selected) {
      if (!matches(link.batchId, request.categoryId, request.unit))
        throw conflict(
          'Chỉ chọn lô đúng loại hoa và đơn vị của yêu cầu đã chốt.',
          'CONTRACT_BATCH_MISMATCH',
        );
    }
    return;
  }
  const requested = await manager.getRepository(RfqLineItem).find({
    select: { id: true, categoryId: true },
    where: { id: In(lines.map((l) => l.rfqLineItemId)) },
  });
  for (const line of lines) {
    if (!line.batchId) continue;
    const categoryId = requested.find((r) => r.id === line.rfqLineItemId)?.categoryId;
    if (!matches(line.batchId, categoryId, line.unit))
      throw conflict('Lô đã đổi đơn vị hoặc loại hoa so với chào giá.', 'CONTRACT_BATCH_MISMATCH');
  }
}
/** Kiểm lại trên dữ liệu đã khóa, kể cả khi đang giao. Chỉ lô không theo dõi sản lượng được phép chỉ truy xuất. */
export async function checkPackingLots(
  manager: EntityManager,
  allocation: Allocation,
  { needed = allocation.quantity, recordSale = false } = {},
) {
  const links = await manager.findBy(AllocationBatch, { allocationId: allocation.id });
  assertContractLots(allocation, links);
  const locked = await lockBatchesOrdered(
    manager,
    links.map((l) => l.batchId),
  );
  await checkLotUnits(manager, allocation, locked, links, recordSale);
  let held = 0,
    tracked = false;
  for (const link of links) {
    const b = locked.get(link.batchId);
    if (
      !b ||
      b.artisanId !== allocation.artisanId ||
      !['published', 'closed'].includes(b.status) ||
      b.reservedQty - b.deliveredQty < link.allocatedQty
    )
      throw conflict(
        'Lô đã chọn đã bị thu hồi hoặc không còn đủ lượng giữ. Liên hệ điều phối trước khi xuất hàng.',
        'CONTRACT_BATCH_MISMATCH',
      );
    if ((b.harvestedQty ?? b.expectedQty) !== null || link.allocatedQty > 0) tracked = true;
    held += link.allocatedQty;
  }
  if (!allocation.contractSnapshot?.lines && tracked && held < needed)
    throw conflict(
      `Đang giữ ${held}/${needed}. Hãy chọn thêm lô đủ số lượng trước khi đóng gói.`,
      'INSUFFICIENT_BATCH_CAPACITY',
      { allocatedQty: held, requestedQty: needed },
    );
  return { links, locked };
}
export async function applyBatchLinks(
  manager: EntityManager,
  allocation: Allocation,
  artisanId: string,
  items: BatchLinkRequest[],
  today: string,
): Promise<void> {
  assertContractLots(allocation, items);
  const totalRequested = items.reduce((sum, item) => sum + item.allocatedQty, 0);
  if (totalRequested > allocation.quantity) {
    throw invalid({
      items: [
        `Tổng số lượng giữ chỗ (${totalRequested.toLocaleString('vi-VN')}) không được vượt số lượng phân bổ (${allocation.quantity.toLocaleString('vi-VN')}).`,
      ],
    });
  }

  const linkRepo = manager.getRepository(AllocationBatch);
  const existing = await linkRepo.findBy({ allocationId: allocation.id });
  const oldMap = new Map(existing.map((e) => [e.batchId, e.allocatedQty]));
  const newMap = new Map(items.map((item) => [item.batchId, item.allocatedQty]));
  const unionIds = [...new Set([...oldMap.keys(), ...newMap.keys()])];
  const locked = await lockBatchesOrdered(manager, unionIds);

  for (const item of items) {
    const batch = locked.get(item.batchId);
    if (!batch || batch.artisanId !== artisanId || !['published', 'closed'].includes(batch.status))
      throw invalid({ batchIds: ['Chỉ liên kết được lô đã công bố của chính bạn.'] });
    if (
      (!oldMap.has(batch.id) || item.allocatedQty > (oldMap.get(batch.id) ?? 0)) &&
      !acceptsNewOrders(batch, today)
    )
      throw conflict('Lô đã ngừng nhận đơn mới. Chọn lô đang bán.', 'BATCH_NOT_FOR_SALE');
    if (item.allocatedQty > 0 && !readyForDelivery(batch, allocation.committedOn))
      throw conflict('Lô dự kiến thu hoạch sau ngày đã hẹn giao.', 'BATCH_NOT_READY');
  }
  await checkLotUnits(manager, allocation, locked, items);

  const batchRepo = manager.getRepository(Batch);
  for (const id of unionIds) {
    const batch = locked.get(id);
    if (!batch) continue;
    const oldQty = oldMap.get(id) ?? 0;
    const newQty = newMap.get(id) ?? 0;
    const delta = newQty - oldQty;
    const totalCap = batch.harvestedQty ?? batch.expectedQty;
    if (delta > 0 && (totalCap === null || batch.reservedQty + delta > totalCap)) {
      const available = Math.max(0, (totalCap ?? 0) - batch.reservedQty);
      throw conflict(
        `Lô ${batch.code} chỉ còn ${available.toLocaleString('vi-VN')} đơn vị khả dụng (đang giữ ${batch.reservedQty.toLocaleString('vi-VN')}/${(totalCap ?? 0).toLocaleString('vi-VN')}).`,
        'INSUFFICIENT_BATCH_CAPACITY',
        {
          batchId: batch.id,
          code: batch.code,
          availableQty: available,
          requestedQty: newQty,
        },
      );
    }
    if (delta !== 0) {
      batch.reservedQty = Math.max(0, batch.reservedQty + delta);
      await batchRepo.save(batch);
    }
  }

  await linkRepo.delete({ allocationId: allocation.id });
  if (items.length > 0) {
    await linkRepo.insert(
      items.map((item) => ({
        allocationId: allocation.id,
        batchId: item.batchId,
        allocatedQty: item.allocatedQty,
      })),
    );
  }
}

export async function releaseBatchLinks(
  manager: EntityManager,
  allocationId: string,
): Promise<void> {
  const linkRepo = manager.getRepository(AllocationBatch);
  const links = await linkRepo.findBy({ allocationId });
  const reservedLinks = links.filter((l) => l.allocatedQty > 0);
  if (reservedLinks.length === 0) return;

  const locked = await lockBatchesOrdered(
    manager,
    reservedLinks.map((l) => l.batchId),
  );
  const batchRepo = manager.getRepository(Batch);
  for (const link of reservedLinks) {
    const batch = locked.get(link.batchId);
    if (batch) {
      batch.reservedQty = Math.max(0, batch.reservedQty - link.allocatedQty);
      await batchRepo.save(batch);
    }
  }
  await linkRepo.update({ allocationId }, { allocatedQty: 0 });
}

export async function trimBatchLinksToQuantity(
  manager: EntityManager,
  allocationId: string,
  remainingQty: number,
): Promise<void> {
  if (remainingQty <= 0) {
    await releaseBatchLinks(manager, allocationId);
    return;
  }
  const linkRepo = manager.getRepository(AllocationBatch);
  const links = await linkRepo.find({ where: { allocationId }, order: { batchId: 'ASC' } });
  const totalAllocated = links.reduce((sum, l) => sum + l.allocatedQty, 0);
  if (totalAllocated <= remainingQty) return;

  let excess = totalAllocated - remainingQty;
  const locked = await lockBatchesOrdered(
    manager,
    links.map((l) => l.batchId),
  );
  const batchRepo = manager.getRepository(Batch);
  for (const link of links) {
    if (excess <= 0 || link.allocatedQty <= 0) continue;
    const drop = Math.min(link.allocatedQty, excess);
    link.allocatedQty -= drop;
    excess -= drop;
    await linkRepo.save(link);
    const batch = locked.get(link.batchId);
    if (batch) {
      batch.reservedQty = Math.max(0, batch.reservedQty - drop);
      await batchRepo.save(batch);
    }
  }
}

export async function recordBatchDelivery(
  manager: EntityManager,
  allocation: Allocation,
  deliveredQty: number,
  fallbackProductId: string | null,
  checked?: Awaited<ReturnType<typeof checkPackingLots>>,
): Promise<void> {
  const allocationId = allocation.id;
  const linkRepo = manager.getRepository(AllocationBatch);
  const { links, locked } =
    checked ??
    (await checkPackingLots(manager, allocation, { needed: deliveredQty, recordSale: true }));
  const soldByProduct = new Map<string, number>();

  // Đơn cũ ghi nhận giao trực tiếp, không đi qua thao tác xuất chuyến.
  if (allocation.deliveredOn)
    assertHarvest(allocation, locked, allocation.deliveredItems, allocation.deliveredOn);
  // Liên kết chỉ để truy xuất từ dữ liệu cũ không ghi vào sổ sản lượng.
  const tracked = links.filter((link) => {
    const batch = locked.get(link.batchId);
    return link.allocatedQty > 0 || (batch && (batch.harvestedQty ?? batch.expectedQty) !== null);
  });
  const breakdown = sourcedLines(allocation);
  const bySource = new Map(allocation.deliveredItems?.map((item) => [item.refId, item.quantity]));
  const byBatch = new Map<string, number>();
  if (breakdown.length) {
    for (const line of breakdown) {
      const count =
        deliveredQty === allocation.quantity
          ? line.quantity
          : breakdown.length === 1
            ? deliveredQty
            : (bySource.get(line.rfqLineItemId) ?? 0);
      if (line.batchId) byBatch.set(line.batchId, (byBatch.get(line.batchId) ?? 0) + count);
      else if (line.productId)
        soldByProduct.set(line.productId, (soldByProduct.get(line.productId) ?? 0) + count);
    }
  } else {
    for (const link of tracked) {
      if (tracked.length > 1 && deliveredQty < allocation.quantity && !allocation.deliveredItems)
        throw conflict('Cần xác nhận số đã giao của từng lô.', 'DELIVERY_ITEMS_REQUIRED');
      byBatch.set(
        link.batchId,
        tracked.length === 1
          ? deliveredQty
          : deliveredQty === allocation.quantity
            ? link.allocatedQty
            : (bySource.get(link.batchId) ?? 0),
      );
    }
  }
  if (tracked.length > 0) {
    for (const link of tracked) {
      const batch = locked.get(link.batchId);
      if (!batch || link.allocatedQty === 0) continue;
      const used = byBatch.get(link.batchId) ?? 0;
      if (used > link.allocatedQty || used < 0)
        throw conflict('Số giao vượt lượng đã giữ của lô.', 'INSUFFICIENT_BATCH_CAPACITY');
      const reserved = batch.reservedQty - (link.allocatedQty - used);
      const delivered = batch.deliveredQty + used;
      const capacity = batch.harvestedQty ?? batch.expectedQty ?? 0;
      if (delivered > reserved || reserved > capacity) {
        throw conflict(
          'Số lượng lô không đủ để ghi nhận giao hàng.',
          'INSUFFICIENT_BATCH_CAPACITY',
          {
            batchId: batch.id,
          },
        );
      }
      await manager.update(Batch, batch.id, { deliveredQty: delivered, reservedQty: reserved });
      await linkRepo.update({ allocationId, batchId: batch.id }, { allocatedQty: used });
      soldByProduct.set(batch.productId, (soldByProduct.get(batch.productId) ?? 0) + used);
    }
  } else if (fallbackProductId && !breakdown.length) {
    soldByProduct.set(fallbackProductId, deliveredQty);
  }

  // Sản phẩm tham chiếu có thể thuộc vườn khác. Chỉ cộng số bán cho vườn thực hiện.
  for (const id of [...soldByProduct.keys()].sort()) {
    const add = soldByProduct.get(id)!;
    if (add > 0)
      await manager
        .getRepository(Product)
        .increment({ id, artisanId: allocation.artisanId }, 'totalSold', add);
  }
}
