import { unitName } from '../../lib/format';
import type { Bid, Plan, RequestDetail } from './api';

/** Phần một chào giá còn hiệu lực đóng góp cho một loại hoa. */
export interface CoverageOffer {
  bid: Bid;
  quantity: number;
  unitPrice: number;
}

/** Nhu cầu và phần được chào của một loại hoa; mọi số trong một dòng cùng đơn vị của dòng đó. */
export interface CoverageLine {
  id: string;
  title: string;
  unit: string;
  needed: number;
  offered: number;
  shortfall: number;
  surplus: number;
  offers: CoverageOffer[];
}

export interface RfqCoverage {
  lines: CoverageLine[];
  /** Chào giá còn hiệu lực có chào ít nhất một loại hoa, theo thứ tự của API. */
  contributors: Bid[];
  /** Mọi loại hoa đủ nếu dùng tất cả chào giá còn hiệu lực. */
  allCovered: boolean;
  /** Có loại hoa được chào vượt nhu cầu: tổng tiền phụ thuộc cách chia nên không tính sẵn. */
  oversupplied: boolean;
  /**
   * Tiền hoa nếu dùng đủ mọi chào giá còn hiệu lực, chỉ có khi không loại nào bị chào vượt nhu cầu (khi đó cách
   * ghép cho phần đã chào là duy nhất). Đây là số dự tính, chưa phải phân bổ đã chốt.
   */
  estimate: number | null;
  earliest: string | null;
  latest: string | null;
}

/** Từ bốn vườn trở lên hoặc có đoạn quá hẹp/tên quá dài, ưu tiên bảng so sánh thay cho dải chia nhỏ. */
export const MAX_SEGMENT_FARMS = 3;
const MIN_SEGMENT_SHARE = 0.18;
const MAX_SEGMENT_NAME = 34;

/**
 * Mức đáp ứng của các chào giá đang có hiệu lực theo từng loại hoa. Chỉ cộng số lượng trong cùng một dòng yêu cầu
 * (cùng đơn vị); tiền là đồng nên cộng được giữa các dòng. Yêu cầu một dòng dùng số lượng và đơn giá chung của chào giá.
 */
export function rfqCoverage(
  request: Pick<RequestDetail, 'bids' | 'lineItems' | 'quantity' | 'unit' | 'title'>,
): RfqCoverage {
  const live = request.bids.filter((bid) => bid.status === 'submitted');
  const multi = (request.lineItems?.length ?? 0) > 1;
  const source = multi
    ? request.lineItems!.map((line) => ({
        id: line.id,
        title: line.title,
        unit: line.unit,
        needed: line.quantity,
        offers: live.flatMap((bid) => {
          const quote = bid.lineItems?.find((item) => item.rfqLineItemId === line.id);
          const unitPrice = Number(quote?.unitPrice);
          return quote && quote.maxQuantity > 0 && Number.isFinite(unitPrice) && unitPrice >= 0
            ? [{ bid, quantity: quote.maxQuantity, unitPrice }]
            : [];
        }),
      }))
    : [
        {
          id: 'main',
          title: request.title ?? '',
          unit: request.unit ?? '',
          needed: request.quantity ?? 0,
          offers: live
            .filter(
              (bid) => bid.quantity > 0 && Number.isFinite(bid.unitPrice) && bid.unitPrice >= 0,
            )
            .map((bid) => ({ bid, quantity: bid.quantity, unitPrice: bid.unitPrice })),
        },
      ];
  const lines = source.map((line) => {
    const offered = line.offers.reduce((sum, offer) => sum + offer.quantity, 0);
    return {
      ...line,
      offered,
      shortfall: Math.max(0, line.needed - offered),
      surplus: Math.max(0, offered - line.needed),
    };
  });
  const contributors = live.filter((bid) =>
    lines.some((line) => line.offers.some((offer) => offer.bid.id === bid.id)),
  );
  const oversupplied = lines.some((line) => line.surplus > 0);
  const dates = contributors.map((bid) => bid.deliverableOn).sort();
  return {
    lines,
    contributors,
    allCovered: lines.length > 0 && lines.every((line) => line.shortfall === 0),
    oversupplied,
    estimate:
      oversupplied || !contributors.length
        ? null
        : lines.reduce(
            (sum, line) =>
              sum +
              line.offers.reduce((value, offer) => value + offer.quantity * offer.unitPrice, 0),
            0,
          ),
    earliest: dates[0] ?? null,
    latest: dates.at(-1) ?? null,
  };
}

/**
 * Có nên vẽ dải chia theo từng vườn hay chuyển sang thanh tổng kèm dòng chữ + bảng so sánh.
 * Tránh các dải nhỏ khó đọc khi có từ 4 vườn trở lên, tỷ trọng đoạn dưới 18% hoặc tên vườn quá dài.
 */
export function canSegmentCoverage(coverage: RfqCoverage): boolean {
  if (!coverage.contributors.length || coverage.contributors.length > MAX_SEGMENT_FARMS) {
    return false;
  }
  return coverage.lines.every((line) => {
    const parts = line.offers.length + (line.shortfall > 0 ? 1 : 0);
    if (parts <= 1) return true;
    const scale = Math.max(line.needed, line.offered);
    if (scale <= 0) return false;
    const quantities = [
      ...line.offers.map((offer) => offer.quantity),
      ...(line.shortfall > 0 ? [line.shortfall] : []),
    ];
    if (quantities.some((qty) => qty / scale < MIN_SEGMENT_SHARE)) return false;
    return line.offers.every(
      (offer) => (offer.bid.artisan?.name ?? 'Nhà vườn').length <= MAX_SEGMENT_NAME,
    );
  });
}

/** Câu tóm tắt đầu khối đáp ứng; chỉ mô tả số liệu, không gợi ý chọn vườn nào. */
export function coverageHeadline(coverage: RfqCoverage): string {
  const kinds = coverage.lines.length;
  const farms = coverage.contributors.length;
  const scope = kinds > 1 ? `cả ${kinds} loại hoa` : 'số lượng cần';
  if (!farms) return 'Chưa có chào giá còn hiệu lực.';
  if (!coverage.allCovered) {
    const short = coverage.lines.filter((line) => line.shortfall > 0).length;
    return kinds > 1
      ? `Ghép mọi chào giá vẫn thiếu ${short}/${kinds} loại hoa.`
      : 'Ghép mọi chào giá vẫn chưa đủ số lượng cần.';
  }
  if (coverage.oversupplied) return `Các chào giá đủ ${scope}, có phần chào vượt nhu cầu.`;
  return farms === 1 ? `Một vườn chào đủ ${scope}.` : `Ghép ${farms} vườn là đủ ${scope}.`;
}

export interface PlanProgressRow {
  title: string | null;
  unit: string;
  needed: number;
  allocated: number;
  shortfall: number;
}

export interface PlanProgressSummary {
  rows: PlanProgressRow[];
  complete: boolean;
  value: number;
  latest: string | null;
}

/** Số đã phân bổ so với nhu cầu của một phương án, theo từng dòng hoa (mỗi dòng một đơn vị). */
export function planProgress(
  plan: Pick<Plan, 'lines' | 'totalQuantity' | 'totalValue' | 'unit'>,
  request: Pick<RequestDetail, 'lineItems' | 'quantity' | 'unit'>,
): PlanProgressSummary {
  const multi = (request.lineItems?.length ?? 0) > 1;
  const rows: PlanProgressRow[] = multi
    ? request.lineItems!.map((line) => {
        const allocated = plan.lines
          .filter((item) => item.rfqLineItemId === line.id)
          .reduce((sum, item) => sum + item.quantity, 0);
        return {
          title: line.title,
          unit: line.unit,
          needed: line.quantity,
          allocated,
          shortfall: Math.max(0, line.quantity - allocated),
        };
      })
    : [
        {
          title: null,
          unit: request.unit ?? plan.unit,
          needed: request.quantity ?? 0,
          allocated: plan.totalQuantity,
          shortfall: Math.max(0, (request.quantity ?? 0) - plan.totalQuantity),
        },
      ];
  const latest =
    plan.lines
      .map((line) => line.deliverableOn)
      .sort()
      .at(-1) ?? null;
  return {
    rows,
    complete: rows.length > 0 && rows.every((row) => row.shortfall === 0),
    value: plan.totalValue,
    latest,
  };
}

/** Tóm tắt tiến độ phân bổ theo đúng đơn vị từng dòng, không cộng gộp khác đơn vị. */
export function formatPlanProgress(progress: PlanProgressSummary): string {
  return progress.rows
    .map((row) => {
      const unit = unitName[row.unit] ?? row.unit;
      const ratio = `${row.allocated.toLocaleString('vi-VN')}/${row.needed.toLocaleString('vi-VN')} ${unit}`;
      const state =
        row.shortfall > 0 ? `Thiếu ${row.shortfall.toLocaleString('vi-VN')} ${unit}` : 'Đủ';
      return row.title ? `${row.title}: ${ratio} (${state})` : `${ratio} (${state})`;
    })
    .join(' · ');
}

/**
 * Tóm tắt phần còn thiếu của phương án theo từng dòng hoa, giữ đúng đơn vị riêng của mỗi dòng.
 * Một dòng trả `"100 bó"`; nhiều dòng liệt kê từng dòng thiếu (`"Cây hồng giống: 50 cây"`) thay vì cộng chéo.
 */
export function formatPlanShortfall(progress: PlanProgressSummary): string | null {
  const shortRows = progress.rows.filter((row) => row.shortfall > 0);
  if (!shortRows.length) return null;
  return shortRows
    .map((row) => {
      const amount = `${row.shortfall.toLocaleString('vi-VN')} ${unitName[row.unit] ?? row.unit}`;
      return row.title ? `${row.title}: ${amount}` : amount;
    })
    .join(', ');
}

/** Nhãn trạng thái phân bổ một dòng hoa trên thanh tóm tắt phương án: phân biệt đủ, thiếu và vượt nhu cầu. */
export function formatLineAllocationNote(
  allocated: number,
  needed: number,
): { text: string; over: boolean } {
  if (allocated > needed) {
    return { text: `(vượt ${(allocated - needed).toLocaleString('vi-VN')})`, over: true };
  }
  if (allocated < needed) {
    return { text: `(thiếu ${(needed - allocated).toLocaleString('vi-VN')})`, over: false };
  }
  return { text: '(đủ)', over: false };
}

/** Tổng số lượng theo từng đơn vị trong một phương án (không cộng chéo khác đơn vị). */
export function planUnitTotals(plan: Pick<Plan, 'lines' | 'totalQuantity' | 'unit'>): string {
  if (!plan.lines.some((line) => line.rfqLineItemId)) {
    return `${plan.totalQuantity.toLocaleString('vi-VN')} ${unitName[plan.unit] ?? plan.unit}`;
  }
  const byUnit = new Map<string, number>();
  for (const line of plan.lines) {
    const unit = line.unit ?? plan.unit;
    byUnit.set(unit, (byUnit.get(unit) ?? 0) + line.quantity);
  }
  return [...byUnit.entries()]
    .map(([unit, qty]) => `${qty.toLocaleString('vi-VN')} ${unitName[unit] ?? unit}`)
    .join(', ');
}

const actorPatterns: Record<string, RegExp> = {
  buyer: /khách mua/i,
  artisan: /nhà vườn/i,
  admin: /ban quản lý|\bbql\b/i,
};

/** Kiểm tra câu hướng dẫn bước tiếp theo đã nêu chủ thể chưa để không lặp hai lần. */
export function nextStepMentionsActor(actor: string | null | undefined, text: string): boolean {
  if (!actor) return false;
  const pattern = actorPatterns[actor];
  return pattern ? pattern.test(text) : false;
}
