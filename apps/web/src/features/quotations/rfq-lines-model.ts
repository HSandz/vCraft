import { unitName } from '../../lib/format';
import type { Bid, RequestDetail, RfqLine } from './api';

export interface BuyerBidCta {
  primaryLabel: string;
  splitLabel: string | null;
}

/**
 * Nhãn nút chính/phụ trong cột trạng thái của khách mua (BUY-04):
 * - 1 chào giá → "Xem chào giá", từ 2 chào giá mới dùng "So sánh N chào giá".
 * - Nhiều loại hoa → "Chia đơn theo loại hoa"; 1 loại hoa → "Chia số lượng" khi có nhiều phương án
 *   hoặc phương án duy nhất chưa đủ số lượng (tránh mời chia loại hoa khi chỉ có 1 loại và 1 chào giá đã đủ).
 */
export function resolveBuyerBidCta(
  request: Pick<RequestDetail, 'status' | 'lineItems' | 'bids'>,
  showsCoveragePanel: boolean,
): BuyerBidCta | null {
  const liveBids = request.bids.filter((bid) => bid.status === 'submitted');
  if (request.status !== 'bidding' || liveBids.length === 0) return null;
  const lineCount = request.lineItems?.length ?? 0;
  const primaryLabel =
    liveBids.length === 1 ? 'Xem chào giá' : `So sánh ${liveBids.length} chào giá`;
  let splitLabel: string | null = null;
  if (lineCount > 0 && !showsCoveragePanel) {
    if (lineCount > 1) {
      splitLabel = 'Chia đơn theo loại hoa';
    } else if (liveBids.length > 1 || !liveBids[0]?.coversRequest) {
      splitLabel = 'Chia số lượng';
    }
  }
  return { primaryLabel, splitLabel };
}

export type BidDrawerAction = 'revise' | 'view-revision' | null;

/**
 * Chỉ mở ngăn chào giá khi có biểu mẫu đề nghị sửa hoặc lịch sử đề nghị sửa; ghi chú thuần hiển thị ngay
 * trên dòng chào giá để không mở ngăn rộng gần như trống (BUY-04).
 */
export function resolveBidDrawerAction(
  phase: RequestDetail['phase'],
  bid: Pick<Bid, 'status' | 'revision'>,
): BidDrawerAction {
  if (bid.revision) return 'view-revision';
  if (phase === 'receiving' && bid.status === 'submitted') return 'revise';
  return null;
}

export interface RevisionLineSummary {
  rfqLineItemId: string;
  title: string;
  unitLabel: string;
  maxQuantity: number;
  currentUnitPrice: number;
  targetUnitPrice: number | null;
  unitDelta: number | null;
  currentSubtotal: number;
  projectedSubtotal: number;
  subtotalDelta: number;
}

export interface RevisionSummary {
  lines: RevisionLineSummary[];
  currentTotal: number;
  projectedTotal: number;
  totalDelta: number;
  percentDelta: number | null;
  changedPriceCount: number;
  dateChanged: boolean;
  hasAnyChange: boolean;
}

/**
 * Tính bảng đối chiếu giá cũ – giá đề xuất – chênh lệch tổng trước khi khách gửi đề nghị sửa chào giá (BUY-07).
 */
export function buildRevisionSummary(
  request: Pick<RequestDetail, 'lineItems' | 'unit'>,
  bid: Pick<Bid, 'lineItems' | 'unitPrice' | 'quantity' | 'total' | 'deliverableOn'>,
  targetPrices: Record<string, number | null>,
  targetDate: string,
): RevisionSummary {
  const rfqLines: RfqLine[] = request.lineItems ?? [];
  const defaultUnit = unitName[request.unit ?? ''] ?? request.unit ?? '';
  const bidLines = bid.lineItems ?? [];

  const lines: RevisionLineSummary[] = bidLines.map((line) => {
    const matched = rfqLines.find((item) => item.id === line.rfqLineItemId);
    const title = matched?.title ?? 'Dòng hoa';
    const unitLabel = matched ? (unitName[matched.unit] ?? matched.unit) : defaultUnit;
    const currentUnitPrice = Number(line.unitPrice);
    const rawTarget = targetPrices[line.rfqLineItemId];
    const targetUnitPrice =
      typeof rawTarget === 'number' && Number.isFinite(rawTarget) && rawTarget > 0
        ? rawTarget
        : null;
    const currentSubtotal = line.maxQuantity * currentUnitPrice;
    const effectivePrice = targetUnitPrice ?? currentUnitPrice;
    const projectedSubtotal = line.maxQuantity * effectivePrice;
    const unitDelta = targetUnitPrice !== null ? targetUnitPrice - currentUnitPrice : null;
    const subtotalDelta = projectedSubtotal - currentSubtotal;
    return {
      rfqLineItemId: line.rfqLineItemId,
      title,
      unitLabel,
      maxQuantity: line.maxQuantity,
      currentUnitPrice,
      targetUnitPrice,
      unitDelta,
      currentSubtotal,
      projectedSubtotal,
      subtotalDelta,
    };
  });

  const currentTotal = lines.length
    ? lines.reduce((sum, line) => sum + line.currentSubtotal, 0)
    : bid.total;
  const projectedTotal = lines.length
    ? lines.reduce((sum, line) => sum + line.projectedSubtotal, 0)
    : bid.total;
  const totalDelta = projectedTotal - currentTotal;
  const percentDelta = currentTotal > 0 ? (totalDelta / currentTotal) * 100 : null;
  const changedPriceCount = lines.filter(
    (line) => line.targetUnitPrice !== null && line.targetUnitPrice !== line.currentUnitPrice,
  ).length;
  const dateChanged = Boolean(targetDate && targetDate !== bid.deliverableOn);

  return {
    lines,
    currentTotal,
    projectedTotal,
    totalDelta,
    percentDelta,
    changedPriceCount,
    dateChanged,
    hasAnyChange: changedPriceCount > 0 || dateChanged,
  };
}
