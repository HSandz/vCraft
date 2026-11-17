export interface LotPhaseInput {
  status?: string;
  expectedHarvestOn?: string | null;
  closedAt?: string | null;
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

/** Câu trạng thái thân thiện với khách cho trang chủ và trang lô (C-2), dùng cùng ngưỡng 14 ngày với fieldStatus. */
export function lotPhase(batch: LotPhaseInput, now: Date = new Date()): string {
  const today = vnToday(now);
  const harvest = batch.expectedHarvestOn ? batch.expectedHarvestOn.slice(0, 10) : null;
  if (batch.status === 'closed' || batch.closedAt) {
    const closedDay = batch.closedAt ? vnToday(new Date(batch.closedAt)) : null;
    const shownDate = harvest && harvest <= today ? harvest : (closedDay ?? harvest);
    return shownDate ? `Đã thu hoạch ${formatVnCalendar(shownDate)}` : 'Đã thu hoạch';
  }
  if (!harvest) return 'Đang chăm tại vườn';
  const diff = daysBetween(today, harvest);
  if (diff > 14) return `Đang lớn, dự kiến thu ${formatVnCalendar(harvest)}`;
  if (diff >= 0) return `Sắp thu hoạch, dự kiến ${formatVnCalendar(harvest)}`;
  return `Đã thu hoạch ${formatVnCalendar(harvest)}`;
}
