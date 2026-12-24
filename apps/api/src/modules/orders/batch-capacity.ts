import { In } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { conflict, invalid } from '../../common/http.js';
import { Product } from '../catalog/catalog.entities.js';
import { Batch } from '../traceability/traceability.entities.js';
import { RfqLineItem } from '../quotations/quotation-lines.entities.js';
import { Allocation, AllocationBatch } from './order.entities.js';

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
  const required = new Map<string, number>();
  for (const line of lines)
    if (line.batchId) required.set(line.batchId, (required.get(line.batchId) ?? 0) + line.quantity);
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
) {
  const lines = allocation.contractSnapshot?.lines?.filter((line) => line.batchId);
  if (!lines?.length) return;
  // Không còn lô nào để kiểm tra: để vòng lặp bên dưới báo lệch lô (`IN ()` rỗng không hợp lệ).
  const rows =
    locked.size === 0
      ? []
      : await manager
          .getRepository(Batch)
          .createQueryBuilder('b')
          .innerJoin(Product, 'p', 'p.id = b.productId')
          .select('b.id', 'id')
          .addSelect('COALESCE(b.expectedUnit, p.unit)', 'unit')
          .addSelect('p.categoryId', 'categoryId')
          .where('b.id IN (:...batchIds)', { batchIds: [...locked.keys()] })
          .orderBy('p.id', 'ASC')
          .setLock('pessimistic_read', undefined, ['p'])
          .getRawMany<{ id: string; unit: string; categoryId: string }>();
  const requested = await manager.getRepository(RfqLineItem).find({
    select: { id: true, categoryId: true },
    where: { id: In(lines.map((l) => l.rfqLineItemId)) },
  });
  for (const line of lines) {
    const row = rows.find((r) => r.id === line.batchId);
    if (
      !row ||
      row.unit !== line.unit ||
      row.categoryId !== requested.find((r) => r.id === line.rfqLineItemId)?.categoryId
    )
      throw conflict('Lô đã đổi đơn vị hoặc loại hoa so với chào giá.', 'CONTRACT_BATCH_MISMATCH');
  }
}
export async function checkPackingLots(manager: EntityManager, allocation: Allocation) {
  if (!allocation.contractSnapshot?.lines) return;
  const links = await manager.findBy(AllocationBatch, { allocationId: allocation.id });
  assertContractLots(allocation, links);
  const locked = await lockBatchesOrdered(
    manager,
    links.map((l) => l.batchId),
  );
  await checkLotUnits(manager, allocation, locked);
  for (const link of links) {
    const b = locked.get(link.batchId);
    if (
      !b ||
      b.artisanId !== allocation.artisanId ||
      !['published', 'closed'].includes(b.status) ||
      b.reservedQty - b.deliveredQty < link.allocatedQty
    )
      throw conflict('Lô đã chọn không còn đủ hàng hoặc đã thu hồi.', 'CONTRACT_BATCH_MISMATCH');
  }
}
export async function applyBatchLinks(
  manager: EntityManager,
  allocation: Allocation,
  artisanId: string,
  items: BatchLinkRequest[],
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
  await checkLotUnits(manager, allocation, locked);

  for (const item of items) {
    const batch = locked.get(item.batchId);
    if (
      !batch ||
      batch.artisanId !== artisanId ||
      !['published', 'closed'].includes(batch.status)
    ) {
      throw invalid({ batchIds: ['Chỉ liên kết được lô đã công bố của chính bạn.'] });
    }
  }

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
  allocationId: string,
  deliveredQty: number,
  fallbackProductId: string | null,
  allocation?: Allocation,
): Promise<void> {
  const linkRepo = manager.getRepository(AllocationBatch);
  const links = await linkRepo.find({ where: { allocationId }, order: { batchId: 'ASC' } });
  if (allocation) assertContractLots(allocation, links);
  const soldByProduct = new Map<string, number>();

  const locked = await lockBatchesOrdered(
    manager,
    links.map((link) => link.batchId),
  );
  // Liên kết chỉ để truy xuất từ dữ liệu cũ không ghi vào sổ sản lượng.
  const tracked = links.filter((link) => {
    const batch = locked.get(link.batchId);
    return link.allocatedQty > 0 || (batch && (batch.harvestedQty ?? batch.expectedQty) !== null);
  });
  const breakdown = allocation?.contractSnapshot?.lines;
  const linkedQty = tracked.reduce((sum, link) => sum + link.allocatedQty, 0);
  let fromBatches = deliveredQty;
  // Chốt giao thiếu: phần đặt từ sản phẩm không theo lô vẫn có thể bù cho số đã giao.
  if (breakdown && deliveredQty < allocation.quantity)
    fromBatches = Math.min(deliveredQty, linkedQty);
  if (breakdown && deliveredQty === allocation.quantity) {
    fromBatches = linkedQty;
    const directProducts = new Map<string, number>();
    for (const line of breakdown) {
      if (line.productId && !line.batchId)
        directProducts.set(
          line.productId,
          (directProducts.get(line.productId) ?? 0) + line.quantity,
        );
    }
    const products = directProducts.size
      ? await manager.findBy(Product, {
          id: In([...directProducts.keys()]),
          artisanId: allocation.artisanId,
        })
      : [];
    for (const product of products) soldByProduct.set(product.id, directProducts.get(product.id)!);
  }
  if (tracked.length > 0) {
    const totalAllocated = tracked.reduce((sum, link) => sum + link.allocatedQty, 0);
    if (fromBatches > totalAllocated) {
      throw conflict(
        'Số lượng giao vượt số lượng đã giữ chỗ theo lô.',
        'INSUFFICIENT_BATCH_CAPACITY',
        {
          allocatedQty: totalAllocated,
          requestedQty: fromBatches,
        },
      );
    }

    let remaining = fromBatches;
    for (const link of tracked) {
      const batch = locked.get(link.batchId);
      if (!batch || link.allocatedQty === 0) continue;
      const used = Math.min(link.allocatedQty, remaining);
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
      remaining -= used;
      await manager.update(Batch, batch.id, { deliveredQty: delivered, reservedQty: reserved });
      await linkRepo.update({ allocationId, batchId: batch.id }, { allocatedQty: used });
      soldByProduct.set(batch.productId, (soldByProduct.get(batch.productId) ?? 0) + used);
    }
  } else if (fallbackProductId && !breakdown) {
    soldByProduct.set(fallbackProductId, deliveredQty);
  }

  if (soldByProduct.size > 0) {
    const productIds = [...soldByProduct.keys()];
    const existingProducts = await manager.getRepository(Product).findBy({ id: In(productIds) });
    for (const product of existingProducts) {
      const add = soldByProduct.get(product.id) ?? 0;
      if (add > 0) {
        await manager.getRepository(Product).increment({ id: product.id }, 'totalSold', add);
      }
    }
  }
}
