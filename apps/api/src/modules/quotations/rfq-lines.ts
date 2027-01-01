import type { EntityManager } from 'typeorm';
import { In, Not } from 'typeorm';
import { invalid } from '../../common/http.js';
import { FlowerCategory, Product, ProductVariant } from '../catalog/catalog.entities.js';
import { acceptsNewOrders, batchCapacity, readyForDelivery } from '../traceability/batch-rules.js';
import { Batch } from '../traceability/traceability.entities.js';
import type { DraftRequestDto } from './quotations.dto.js';
import type { BidLineDto, RfqLineDto } from './rfq-lines.dto.js';
import { BidLineItem, RfqLineItem } from './quotation-lines.entities.js';

export type RfqLine = RfqLineItem;
export type BidLine = BidLineItem;

export function legacyRequestSummary(dto: DraftRequestDto): DraftRequestDto {
  const first = dto.lineItems?.[0];
  if (!first) return dto;
  return {
    ...dto,
    categoryId: first.categoryId,
    referenceProductId: first.productId ?? null,
    quantity: first.quantity,
    unit: first.unit,
    title: dto.title ?? (first.title.length >= 5 ? first.title : 'Yêu cầu ' + first.title),
    specification: dto.specification ?? 'Quy cách: ' + (first.specNote || first.title),
  };
}

export function listRfqLines(manager: EntityManager, id: string): Promise<RfqLine[]> {
  return manager.find(RfqLineItem, { where: { requestId: id }, order: { lineIndex: 'ASC' } });
}

export async function storeRfqLines(manager: EntityManager, id: string, lines: RfqLineDto[]) {
  const categories = new Set(lines.map((line) => line.categoryId));
  if ((await manager.countBy(FlowerCategory, { id: In([...categories]) })) !== categories.size)
    throw invalid({ lineItems: ['Phân loại trong yêu cầu không tồn tại.'] });
  for (const line of lines) {
    const product = line.productId
      ? await manager.findOneBy(Product, { id: line.productId, categoryId: line.categoryId })
      : null;
    if (line.productId && !product)
      throw invalid({ lineItems: ['Sản phẩm tham chiếu không thuộc phân loại đã chọn.'] });
    if (
      line.variantId &&
      (!product ||
        !(await manager.existsBy(ProductVariant, {
          id: line.variantId,
          productId: product.id,
          unit: line.unit,
        })))
    )
      throw invalid({ lineItems: ['Biến thể tham chiếu không thuộc sản phẩm hoặc khác đơn vị.'] });
  }
  await manager.delete(RfqLineItem, { requestId: id });
  await manager.insert(
    RfqLineItem,
    lines.map((line, index) => ({
      requestId: id,
      lineIndex: index,
      categoryId: line.categoryId,
      productId: line.productId ?? null,
      variantId: line.variantId ?? null,
      title: line.title,
      quantity: line.quantity,
      unit: line.unit,
      specNote: line.specNote ?? null,
    })),
  );
}

export function listBidLines(manager: EntityManager, ids: string[]): Promise<BidLine[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return manager
    .getRepository(BidLineItem)
    .createQueryBuilder('l')
    .innerJoin(RfqLineItem, 'r', 'r.id = l.rfqLineItemId')
    .where('l.bidId IN (:...ids)', { ids })
    .orderBy('r.lineIndex', 'ASC')
    .getMany();
}

export async function validateBidLines(
  manager: EntityManager,
  lines: RfqLine[],
  quotes: BidLineDto[],
  artisanId: string,
  today: string,
  deliverableOn: string,
) {
  const ids = new Set<string>();
  for (const quote of quotes) {
    const line = lines.find((item) => item.id === quote.rfqLineItemId);
    if (!line || ids.has(line.id) || quote.maxQuantity > line.quantity) {
      throw invalid({
        lineItems: ['Mỗi dòng chỉ được chào một lần và số lượng không vượt quá yêu cầu.'],
      });
    }
    ids.add(line.id);
    if (quote.batchId) {
      const batch = await manager.findOneBy(Batch, {
        id: quote.batchId,
        artisanId,
        status: 'published',
      });
      const product = batch
        ? await manager.findOneBy(Product, { id: batch.productId, categoryId: line.categoryId })
        : null;
      if (batch && (!acceptsNewOrders(batch, today) || !readyForDelivery(batch, deliverableOn)))
        throw invalid({
          lineItems: ['Lô đã hết hạn nhận đơn hoặc chưa thể thu hoạch vào ngày hẹn.'],
        });
      if (
        batch &&
        (batchCapacity(batch).availableQty ?? 0) <
          quotes.filter((q) => q.batchId === batch.id).reduce((sum, q) => sum + q.maxQuantity, 0)
      )
        throw invalid({
          lineItems: ['Lô chưa khai sản lượng hoặc không đủ cho tổng số lượng đã chào.'],
        });
      if (!batch || !product || (batch.expectedUnit ?? product.unit) !== line.unit)
        throw invalid({
          lineItems: ['Lô hoa phải thuộc nhà vườn, đúng phân loại và đơn vị của dòng.'],
        });
    }
  }
}

export async function saveBidLines(manager: EntityManager, id: string, quotes: BidLineDto[]) {
  const kept = quotes.map((quote) => quote.rfqLineItemId);
  // Xóa dòng không còn trong danh sách mới; danh sách rỗng nghĩa là xóa hết dòng của chào giá.
  await manager.delete(BidLineItem, {
    bidId: id,
    ...(kept.length > 0 ? { rfqLineItemId: Not(In(kept)) } : {}),
  });
  if (quotes.length === 0) return;
  await manager
    .createQueryBuilder()
    .insert()
    .into(BidLineItem)
    .values(
      quotes.map((quote) => ({
        bidId: id,
        rfqLineItemId: quote.rfqLineItemId,
        unitPrice: String(quote.unitPrice),
        maxQuantity: quote.maxQuantity,
        batchId: quote.batchId ?? null,
        notes: quote.notes ?? null,
      })),
    )
    .orUpdate(['unitPrice', 'maxQuantity', 'batchId', 'notes'], ['bidId', 'rfqLineItemId'])
    .execute();
}
