import { dayNumber } from './timeline';

export interface LotPhaseInput {
  status?: string;
  startDate?: string;
  expectedHarvestOn?: string | null;
  closedAt?: string | null;
}

type LotKind = 'seedling' | 'potted' | 'cut';

function detectLotKind(batch: {
  name?: string;
  expectedUnit?: string | null;
  product?: { name?: string; unit?: string | null };
}): LotKind {
  const combined = `${batch.product?.name ?? ''} ${batch.name ?? ''}`.toLocaleLowerCase('vi');
  const unit = batch.expectedUnit ?? batch.product?.unit ?? null;
  if (combined.includes('cây giống') || unit === 'cay') return 'seedling';
  if (combined.includes('chậu') || unit === 'chau') return 'potted';
  return 'cut';
}

function closedEndDate(
  batch: LotPhaseInput,
  today: string,
): { closedDay: string | null; baseEnd: string | null } {
  const harvest = batch.expectedHarvestOn ? batch.expectedHarvestOn.slice(0, 10) : null;
  const closedDay = batch.closedAt ? vnToday(new Date(batch.closedAt)) : null;
  const validHarvest =
    harvest && harvest <= today && (!closedDay || harvest <= closedDay) ? harvest : null;
  return { closedDay, baseEnd: validHarvest ?? closedDay };
}

const VN_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

/** Ngày lịch (YYYY-MM-DD) theo múi giờ Việt Nam (UTC+7). */
export function vnToday(now: Date = new Date()): string {
  return new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

function formatVnCalendar(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split('-');
  return `${Number(day)}/${Number(month)}/${year}`;
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`) -
      Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`)) /
      DAY_MS,
  );
}

export interface LotLeadInput extends LotPhaseInput {
  code?: string;
  startDate?: string;
  name: string;
  product: { name: string; unit: string };
  artisan: { name: string };
}

export interface LotDayInput extends LotPhaseInput {
  startDate: string;
  milestones?: readonly { doneOn: string }[];
}

export interface LotDaySummary {
  kind: 'upcoming' | 'active' | 'ended';
  eyebrow: string;
  value: string;
  unit: string | null;
  days: number | null;
  ariaLabel: string;
}

/** Kiểm tra lứa chưa thu và đang có ngày thu dự kiến từ hôm nay trở đi theo giờ Việt Nam. */
export function isLotOngoing(batch: LotPhaseInput, now: Date = new Date()): boolean {
  if (batch.status === 'closed' || batch.closedAt) return false;
  if (!batch.expectedHarvestOn) return false;
  return batch.expectedHarvestOn.slice(0, 10) >= vnToday(now);
}

/**
 * Tính số ngày hiển thị trên bìa trang truy xuất theo lịch Việt Nam (tính cả ngày bắt đầu = ngày 1).
 * Tránh số âm hoặc 0 cho lô khởi lứa trong tương lai và chỉ dừng đếm khi lô đã đóng (QT-TX-10).
 */
export function lotDaySummary(batch: LotDayInput, now: Date = new Date()): LotDaySummary {
  const today = vnToday(now);
  const start = batch.startDate.slice(0, 10);
  const closed = batch.status === 'closed' || Boolean(batch.closedAt);

  if (closed) {
    let lastMilestone: string | null = null;
    for (const milestone of batch.milestones ?? []) {
      const done = milestone.doneOn.slice(0, 10);
      if (done <= today && (!lastMilestone || done > lastMilestone)) {
        lastMilestone = done;
      }
    }
    const { closedDay, baseEnd } = closedEndDate(batch, today);
    const endDate =
      lastMilestone &&
      (!baseEnd || (lastMilestone > baseEnd && (!closedDay || lastMilestone <= closedDay)))
        ? lastMilestone
        : baseEnd;
    if (endDate && endDate >= start) {
      const days = dayNumber(start, endDate);
      return {
        kind: 'ended',
        eyebrow: 'Lô đã đóng',
        value: String(days),
        unit: 'ngày',
        days,
        ariaLabel: `Lô đã đóng sau ${days} ngày`,
      };
    }
    return {
      kind: 'ended',
      eyebrow: 'Trạng thái',
      value: 'Đã đóng',
      unit: null,
      days: null,
      ariaLabel: 'Lô đã đóng',
    };
  }

  if (start > today) {
    const remaining = daysBetween(today, start);
    return {
      kind: 'upcoming',
      eyebrow: 'Bắt đầu sau',
      value: String(remaining),
      unit: 'ngày',
      days: null,
      ariaLabel: `Lứa dự kiến bắt đầu sau ${remaining} ngày, ngày ${formatVnCalendar(start)}`,
    };
  }

  const days = dayNumber(start, today);
  const harvest = batch.expectedHarvestOn ? batch.expectedHarvestOn.slice(0, 10) : null;
  if (harvest && harvest < today) {
    return {
      kind: 'active',
      eyebrow: 'Lô chưa đóng',
      value: String(days),
      unit: 'ngày',
      days,
      ariaLabel: `Lô chưa đóng, đã qua ${days} ngày kể từ ${formatVnCalendar(start)}`,
    };
  }
  return {
    kind: 'active',
    eyebrow: 'Ngày thứ',
    value: String(days),
    unit: null,
    days,
    ariaLabel: `Ngày thứ ${days} tính từ ${formatVnCalendar(start)}`,
  };
}

/** Câu giới thiệu xác minh được theo mã lô, nhà vườn và lịch chăm sóc (không suy đoán người xem cầm sản phẩm). */
export function lotLeadSentence(batch: LotLeadInput, now: Date = new Date()): string {
  const kind = detectLotKind(batch);
  const lotRef = batch.code ? `lứa ${batch.code}` : 'lứa này';
  if (kind === 'seedling') {
    return `Nhật ký ${lotRef} (cây giống) tại ${batch.artisan.name}.`;
  }
  const today = vnToday(now);
  const start = batch.startDate ? batch.startDate.slice(0, 10) : null;
  const open = !batch.closedAt && batch.status !== 'closed';
  if (open && start && start > today) {
    return `Kế hoạch ${lotRef} tại ${batch.artisan.name}, bắt đầu ${formatVnCalendar(start)}.`;
  }
  const harvest = batch.expectedHarvestOn ? batch.expectedHarvestOn.slice(0, 10) : null;
  if (open && !harvest) {
    return `Nhật ký ${lotRef}, đang chăm tại ${batch.artisan.name}.`;
  }
  if (open && harvest) {
    const diff = daysBetween(today, harvest);
    if (diff > 14) {
      return `Nhật ký ${lotRef}, đang lớn tại ${batch.artisan.name}.`;
    }
    if (diff >= 0) {
      return kind === 'potted'
        ? `Nhật ký ${lotRef} (hoa chậu), sắp sẵn sàng tại ${batch.artisan.name}.`
        : `Nhật ký ${lotRef}, sắp đến kỳ thu hoạch tại ${batch.artisan.name}.`;
    }
  }
  return `Nhật ký ${lotRef} của ${batch.artisan.name}.`;
}

export interface LotMilestoneBrief {
  stage: string;
  doneOn: string;
}

export interface LotPhaseLabelInput extends LotPhaseInput {
  name?: string;
  expectedUnit?: string | null;
  product?: { name?: string; unit?: string | null };
  milestones?: readonly LotMilestoneBrief[];
}

const POST_GROWING_STAGE_RE = /thu hoạch|cắt hoa|phân loại|đóng gói|bó hoa|xuất vườn/i;
const PUBLIC_LOT_CODE_RE = /^[A-Z]{2,4}-(?:DEMO-)?[A-Z0-9]{2,8}-[A-Z0-9]{2,8}$/;

/** Kiểm tra mã lô có khớp định dạng mã công khai trước khi nhắc lại ở màn hình thu hồi. */
export function isPublicLotCode(code: string | null | undefined): boolean {
  if (!code) return false;
  return PUBLIC_LOT_CODE_RE.test(code.trim().toUpperCase());
}

/** Lấy công đoạn ghi nhận mới nhất trong nhật ký lô (theo ngày giảm dần, cùng ngày lấy mốc sau). */
export function lotLatestStage(
  milestones: readonly LotMilestoneBrief[] | undefined,
  startDate?: string,
): { stage: string; doneOn: string; day: number | null } | null {
  if (!milestones?.length) return null;
  let latest = milestones[0]!;
  for (let i = 1; i < milestones.length; i += 1) {
    const candidate = milestones[i]!;
    if (candidate.doneOn.slice(0, 10) >= latest.doneOn.slice(0, 10)) {
      latest = candidate;
    }
  }
  return {
    stage: latest.stage,
    doneOn: latest.doneOn,
    day: startDate ? dayNumber(startDate, latest.doneOn) : null,
  };
}

/**
 * Nhãn trạng thái hồ sơ lô cho trang truy xuất (tuân QT-TX-10).
 * Tách trạng thái hồ sơ ("Lô chưa đóng") khỏi công đoạn ghi nhận gần nhất để không mâu thuẫn khi
 * lô đã có mốc thu hoạch/đóng gói hoặc đã qua ngày dự kiến nhưng chưa đóng sổ.
 */
export function lotPhaseLabel(batch: LotPhaseLabelInput, now: Date = new Date()): string {
  const today = vnToday(now);
  if (batch.status === 'closed' || batch.closedAt) return 'Lô đã hoàn tất';
  if (batch.startDate && batch.startDate.slice(0, 10) > today) return 'Sắp khởi lứa';
  const latest = lotLatestStage(batch.milestones, batch.startDate);
  if (latest && POST_GROWING_STAGE_RE.test(latest.stage)) {
    return 'Lô chưa đóng';
  }
  const kind = detectLotKind(batch);
  const harvest = batch.expectedHarvestOn ? batch.expectedHarvestOn.slice(0, 10) : null;
  if (!harvest) return kind === 'seedling' ? 'Đang ươm tại vườn' : 'Đang chăm tại vườn';
  const diff = daysBetween(today, harvest);
  if (diff > 14) return kind === 'seedling' ? 'Đang ươm tại vườn' : 'Đang lớn';
  if (diff >= 0) {
    if (kind === 'seedling') return 'Sắp xuất vườn';
    if (kind === 'potted') return 'Sắp sẵn sàng';
    return 'Sắp thu hoạch';
  }
  // QT-TX-10: lô chưa đóng không tự kết luận "Đã thu hoạch" và cũng không khẳng định "Đang trồng"
  // khi đã qua ngày dự kiến.
  return 'Lô chưa đóng';
}

/** Câu trạng thái thân thiện với khách cho trang chủ và xem trước nhật ký (QT-TX-10, C-2). */
export function lotPhase(batch: LotPhaseInput, now: Date = new Date()): string {
  const today = vnToday(now);
  const harvest = batch.expectedHarvestOn ? batch.expectedHarvestOn.slice(0, 10) : null;
  if (batch.status === 'closed' || batch.closedAt) {
    const { baseEnd: shownDate } = closedEndDate(batch, today);
    return shownDate ? `Đã hoàn tất ${formatVnCalendar(shownDate)}` : 'Đã hoàn tất';
  }
  if (batch.startDate && batch.startDate.slice(0, 10) > today) {
    return `Sắp khởi lứa, bắt đầu ${formatVnCalendar(batch.startDate)}`;
  }
  if (!harvest) return 'Đang chăm tại vườn';
  const diff = daysBetween(today, harvest);
  if (diff > 14) return `Đang lớn, dự kiến thu ${formatVnCalendar(harvest)}`;
  if (diff >= 0) return `Sắp thu hoạch, dự kiến ${formatVnCalendar(harvest)}`;
  return `Lô chưa đóng, qua ngày dự kiến ${formatVnCalendar(harvest)}`;
}
