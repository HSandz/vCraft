import type { EntityManager } from 'typeorm';
import { In } from 'typeorm';
import { invalid } from '../../common/http.js';
import { FlowerCategory, Product, ProductVariant } from '../catalog/catalog.entities.js';
import { Batch } from '../traceability/traceability.entities.js';
import type { DraftRequestDto } from './quotations.dto.js';
import type { BidLineDto, RfqLineDto } from './rfq-lines.dto.js';

export type RfqLine = RfqLineDto & { id: string; requestId: string; lineIndex: number };
export type BidLine = Omit<BidLineDto, 'unitPrice'> & {
  id: string;
  bidId: string;
  unitPrice: string;
};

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

export function listRfqLines(manager: EntityManager, id: string) {
  return manager.query<RfqLine[]>(
    'SELECT * FROM rfq_line_items WHERE "requestId" = $1 ORDER BY "lineIndex"',
    [id],
  );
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
  await manager.query('DELETE FROM rfq_line_items WHERE "requestId" = $1', [id]);
  for (const [index, line] of lines.entries()) {
    await manager.query(
      `INSERT INTO rfq_line_items ("requestId","lineIndex","categoryId","productId","variantId",title,quantity,unit,"specNote")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        id,
        index,
        line.categoryId,
        line.productId ?? null,
        line.variantId ?? null,
        line.title,
        line.quantity,
        line.unit,
        line.specNote ?? null,
      ],
    );
  }
}

export function listBidLines(manager: EntityManager, ids: string[]) {
  return manager.query<BidLine[]>(
    `SELECT l.* FROM bid_line_items l JOIN rfq_line_items r ON r.id = l."rfqLineItemId"
      WHERE l."bidId" = ANY($1::uuid[]) ORDER BY r."lineIndex"`,
    [ids],
  );
}

export async function validateBidLines(
  manager: EntityManager,
  lines: RfqLine[],
  quotes: BidLineDto[],
  artisanId: string,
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
        status: In(['published', 'closed']),
      });
      const product = batch
        ? await manager.findOneBy(Product, { id: batch.productId, categoryId: line.categoryId })
        : null;
      if (!batch || !product || (batch.expectedUnit ?? product.unit) !== line.unit)
        throw invalid({
          lineItems: ['Lô hoa phải thuộc nhà vườn, đúng phân loại và đơn vị của dòng.'],
        });
    }
  }
}

export async function saveBidLines(manager: EntityManager, id: string, quotes: BidLineDto[]) {
  await manager.query(
    'DELETE FROM bid_line_items WHERE "bidId" = $1 AND "rfqLineItemId" <> ALL($2::uuid[])',
    [id, quotes.map((quote) => quote.rfqLineItemId)],
  );
  for (const quote of quotes) {
    await manager.query(
      `INSERT INTO bid_line_items ("bidId","rfqLineItemId","unitPrice","maxQuantity","batchId",notes)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT ("bidId","rfqLineItemId") DO UPDATE
       SET "unitPrice" = EXCLUDED."unitPrice","maxQuantity" = EXCLUDED."maxQuantity","batchId" = EXCLUDED."batchId",notes = EXCLUDED.notes`,
      [
        id,
        quote.rfqLineItemId,
        quote.unitPrice,
        quote.maxQuantity,
        quote.batchId ?? null,
        quote.notes ?? null,
      ],
    );
  }
}
