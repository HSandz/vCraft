import { date, dateTime, unitName } from '../../lib/format';
import type { Media } from '../../lib/types';
import type { BatchBoardResponse } from '../traceability/manage-api';
import { ALL_STAGE_COLUMNS, type BatchStageKey } from '../traceability/stage-board';
import { formatOverdue } from './wait-time';
import type { ArtisanWork, FarmOperation } from './work-items';

export interface TodayPriority {
  eyebrow: string;
  urgent: boolean;
  title: string;
  subject?: string;
  meta: string;
  ctaLabel: string;
  to: string;
}

export interface LotBarSegment {
  key: BatchStageKey;
  label: string;
  count: number;
  revoked: boolean;
  to: string;
}

export interface QuickJournalLot {
  id: string;
  code: string;
  name: string;
  meta: string;
  photo: Media | null;
  to: string;
}

/** Xác định vụ hoa Tây Tựu hiện tại từ ngày Việt Nam (`YYYY-MM-DD`). */
export function flowerSeasonLabel(isoDay?: string | null): string {
  const month =
    isoDay && /^\d{4}-(\d{2})-\d{2}$/.test(isoDay)
      ? Number(isoDay.slice(5, 7))
      : Number(
          new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Ho_Chi_Minh',
            month: '2-digit',
          }).format(new Date()),
        );
  if (month >= 3 && month <= 6) return 'VỤ XUÂN HÈ';
  if (month >= 7 && month <= 10) return 'VỤ THU ĐÔNG';
  return 'VỤ ĐÔNG XUÂN';
}

function qtyText(quantity: number | null, unit: string | null): string {
  if (quantity === null || quantity === undefined) return '';
  const u = unitName[unit ?? ''] ?? unit ?? '';
  return `${quantity.toLocaleString('vi-VN')}${u ? ` ${u}` : ''}`;
}

export const jobLabels: Record<FarmOperation['action'], string> = {
  deposit: 'Chờ khách đặt cọc',
  balance: 'Chờ khách trả đủ',
  external: 'Chờ người giao',
  revoked: 'Lô bị thu hồi',
  missing: 'Khách báo chưa nhận',
  ready: 'Chuẩn bị bàn giao tại vườn',
  dispatch: 'Bắt đầu giao',
  handoff: 'Ghi nhận bàn giao',
  prepare: 'Chuẩn bị đơn lẻ',
  check_in: 'Đón khách tham quan',
  harvest: 'Chờ thu hoạch',
  scheduled: 'Chờ đến ngày giao',
  replacement_expired: 'Đã hết hạn giao bù',
  coordinate: 'Chờ điều phối chuyến giao',
};
export const jobKinds: Record<FarmOperation['kind'], string> = {
  retail: 'Đơn lẻ',
  wholesale: 'Đơn sỉ',
  shipment: 'Giao hàng',
  tour: 'Tham quan',
};

export function jobDeadline(job: FarmOperation) {
  if (job.kind === 'tour') return 'Đón ' + dateTime(job.dueAt);
  if (job.dueKind === 'replacement') return 'Hạn giao bù ' + dateTime(job.dueAt);
  if (job.kind === 'wholesale' || job.dueKind === 'commitment')
    return 'Ngày cam kết ' + date(job.dueAt);
  return 'Hẹn giao ' + dateTime(job.dueAt);
}
export function operationLink(job: FarmOperation) {
  switch (job.kind) {
    case 'tour':
      return '/quan-ly/tham-quan?muc=soat-ve&buoi=all&tim=' + encodeURIComponent(job.code);
    case 'retail':
      return '/quan-ly/don-ban-le/' + job.id;
    case 'shipment':
      return '/giao-hang?chuyen=' + job.id + '#chuyen-' + job.id;
    case 'wholesale':
      return `/quan-ly/phan-viec/${job.orderId}#phan-${job.id}`;
  }
}
export function partAmount(row: ArtisanWork['allocations']['items'][number]) {
  return (
    row.unitTotals?.map((i) => qtyText(i.quantity, i.unit)).join(' · ') ||
    qtyText(row.quantity, row.unit)
  );
}
export function partTask(row: ArtisanWork['allocations']['items'][number]) {
  return row.status === 'pending'
    ? 'Cần bắt đầu'
    : row.status === 'in_production'
      ? 'Đang làm, cần giao'
      : row.status === 'packed'
        ? 'Cần lập chuyến'
        : 'Xếp chuyến tiếp theo';
}

/**
 * Chọn đúng một việc ưu tiên nhất trong ngày cho khối "Ưu tiên hôm nay" của Sổ vườn (#mau-5).
 * Không tạo dữ liệu giả: chỉ chọn từ dữ liệu thật của `/api/my/work`.
 */
export function pickTodayPriority(work: ArtisanWork | undefined): TodayPriority {
  if (!work) {
    return {
      eyebrow: 'ƯU TIÊN HÔM NAY',
      urgent: false,
      title: 'Mở sổ quản lý lô và phần việc',
      meta: 'Theo dõi sản lượng và nhật ký toàn vườn',
      ctaLabel: 'Mở quản lý lô',
      to: '/quan-ly/lo',
    };
  }

  const sortedAllocations = work.allocations.items
    .slice()
    .sort((a, b) => Number(b.late) - Number(a.late) || a.committedOn.localeCompare(b.committedOn));
  const topAlloc = sortedAllocations[0];
  const topJob = work.operations?.find((job) => job.state !== 'waiting');
  const topRealloc = work.reallocations.items[0];
  const topBid = work.awaitingBid.items[0];
  const dayEnd = (day?: string) => (day ? Date.parse(day + 'T23:59:59.999+07:00') : Infinity);
  const allocationAt = dayEnd(topAlloc?.committedOn);
  const proposalAt = dayEnd(topRealloc?.committedOn);
  const bidAt = topBid?.bidDeadline ? Date.parse(topBid.bidDeadline) : Infinity;
  const jobAt = topJob ? Date.parse(topJob.dueAt) : Infinity;
  const earliest = Math.min(jobAt, bidAt, allocationAt, proposalAt);
  if (topJob && (topJob.state === 'issue' || earliest === jobAt))
    return {
      eyebrow: topJob.state === 'issue' ? 'Cần xác minh' : jobKinds[topJob.kind],
      urgent: topJob.state === 'issue' || topJob.late,
      title: jobLabels[topJob.action],
      subject: topJob.title,
      meta: `${topJob.code} · ${jobDeadline(topJob)}`,
      ctaLabel:
        topJob.kind === 'tour'
          ? 'Soát vé tại vườn'
          : topJob.kind === 'shipment'
            ? 'Mở chuyến giao'
            : 'Mở đơn hàng',
      to: operationLink(topJob),
    };
  if (topAlloc && allocationAt === earliest) {
    const overdue = topAlloc.late ? formatOverdue(topAlloc.committedOn) : null;
    const amount = partAmount(topAlloc);
    return {
      eyebrow: topAlloc.late ? (overdue ?? 'Quá hạn giao') : 'Ưu tiên hôm nay',
      urgent: topAlloc.late,
      title: [partTask(topAlloc), amount].filter(Boolean).join(' · '),
      subject: topAlloc.title,
      meta: `Hạn ${date(topAlloc.committedOn)} · Đơn ${topAlloc.code}`,
      ctaLabel: 'Mở phần việc',
      to: `/quan-ly/phan-viec/${topAlloc.orderId}`,
    };
  }

  if (topRealloc && proposalAt === earliest) {
    const amount = qtyText(topRealloc.quantity, topRealloc.unit);
    return {
      eyebrow: 'ƯU TIÊN HÔM NAY',
      urgent: false,
      title: amount ? `Đề nghị giao thêm ${amount}` : 'Đề nghị giao thêm',
      subject: topRealloc.requestTitle,
      meta: `Giao ${date(topRealloc.committedOn)} · Đơn ${topRealloc.requestCode}`,
      ctaLabel: 'Xem đề nghị',
      to: '/quan-ly/phan-viec#de-nghi',
    };
  }

  if (topBid) {
    const amount = qtyText(topBid.quantity, topBid.unit);
    return {
      eyebrow: 'ƯU TIÊN HÔM NAY',
      urgent: false,
      title: amount ? `Chào giá ${amount}` : 'Chào giá',
      subject: topBid.title,
      meta: [
        topBid.bidDeadline ? `Hạn chào ${dateTime(topBid.bidDeadline)}` : null,
        `Mã ${topBid.code}`,
      ]
        .filter(Boolean)
        .join(' · '),
      ctaLabel: 'Mở yêu cầu',
      to: `/quan-ly/yeu-cau-nhan-duoc/${topBid.id}`,
    };
  }

  if ((work.todayToursCount ?? 0) > 0) {
    const count = work.todayToursCount ?? 0;
    return {
      eyebrow: 'LỊCH HÔM NAY',
      urgent: false,
      title: `Đón ${count.toLocaleString('vi-VN')} lượt khách tham quan hôm nay`,
      meta: 'Kiểm tra danh sách đặt lịch và soát vé tại cổng vườn',
      ctaLabel: 'Soát vé tại vườn',
      to: '/quan-ly/tham-quan',
    };
  }

  const waiting = work.operations?.[0];
  if (waiting)
    return {
      eyebrow: 'Đang chờ',
      title: jobLabels[waiting.action],
      meta: `${waiting.code} · ${waiting.title}`,
      urgent: false,
      to: operationLink(waiting),
      ctaLabel: 'Xem tiến độ',
    };
  const topDraft = work.draftBatches.items[0];
  if (topDraft) {
    return {
      eyebrow: 'VIỆC CẦN HOÀN THIỆN',
      urgent: false,
      title: 'Hoàn thiện lô nháp',
      subject: topDraft.name,
      meta: `${topDraft.code} · Bắt đầu ${date(topDraft.startDate)}`,
      ctaLabel: 'Mở lô nháp',
      to: `/quan-ly/lo/${topDraft.id}`,
    };
  }

  return {
    eyebrow: 'TRẠNG THÁI HÔM NAY',
    urgent: false,
    title: 'Hôm nay chưa có đơn hay phần việc gấp',
    meta: 'Bạn có thể cập nhật nhật ký lô hoặc rà soát tồn kho hoa đang mở bán',
    ctaLabel: 'Mở bảng lô hoa',
    to: '/quan-ly/lo?xem=bang',
  };
}

/**
 * Tạo các đoạn thanh tỷ lệ và nhãn chú thích cho dải "Lô trong vườn" theo tổng toàn vườn thật (FARM-04).
 * Chỉ hiện các nhóm có ít nhất 1 lô để giữ giao diện gọn, rõ và trung thực với toàn vườn.
 */
export function buildLotBarSegments(board: BatchBoardResponse | undefined): LotBarSegment[] {
  if (!board || board.total === 0) return [];
  return ALL_STAGE_COLUMNS.map((col) => ({
    key: col.key,
    label: col.label,
    count: board.stageCounts[col.key] ?? 0,
    revoked: col.key === 'thu-hoi',
    to: `/quan-ly/lo?xem=bang&giai-doan=${encodeURIComponent(col.key)}`,
  })).filter((segment) => segment.count > 0);
}

/**
 * Chọn lô phù hợp nhất cho hàng thao tác nhanh "Ghi nhật ký" ở chân thẻ Sổ vườn.
 * Ưu tiên lô đang theo dõi (draft/published) có thể ghi mốc mới, không chọn lô đã đóng hoặc thu hồi.
 */
export function pickQuickJournalLot(
  work: ArtisanWork | undefined,
  board: BatchBoardResponse | undefined,
): QuickJournalLot | null {
  const fromWork = work?.activeBatches?.[0];
  if (fromWork) {
    const dateNote = fromWork.latestMilestoneOn
      ? `Cập nhật gần nhất ${date(fromWork.latestMilestoneOn)}`
      : `Bắt đầu ${date(fromWork.startDate)}`;
    return {
      id: fromWork.id,
      code: fromWork.code,
      name: fromWork.name,
      meta: `${fromWork.code} · ${dateNote}`,
      photo: fromWork.latestPhoto ?? null,
      to: `/quan-ly/lo/${fromWork.id}#ghi-moc`,
    };
  }

  const fromBoard = board?.items.find((b) => b.status === 'published' || b.status === 'draft');
  if (fromBoard) {
    const dateNote = fromBoard.latestMilestoneOn
      ? `Cập nhật gần nhất ${date(fromBoard.latestMilestoneOn)}`
      : `Bắt đầu ${date(fromBoard.startDate)}`;
    return {
      id: fromBoard.id,
      code: fromBoard.code,
      name: fromBoard.name,
      meta: `${fromBoard.code} · ${dateNote}`,
      photo: fromBoard.latestPhoto ?? null,
      to: `/quan-ly/lo/${fromBoard.id}#ghi-moc`,
    };
  }

  const fromDraft = work?.draftBatches.items[0];
  if (fromDraft) {
    return {
      id: fromDraft.id,
      code: fromDraft.code,
      name: fromDraft.name,
      meta: `${fromDraft.code} · Bắt đầu ${date(fromDraft.startDate)}`,
      photo: null,
      to: `/quan-ly/lo/${fromDraft.id}#ghi-moc`,
    };
  }

  return null;
}
