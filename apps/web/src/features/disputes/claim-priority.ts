import { COORDINATOR_ROLES, FINANCE_ROLES, type Role } from '../auth/api';

export type ClaimSide = 'buyer' | 'farm' | 'staff';

interface Task {
  status: string;
  createdAt: string;
  vendorResponseDueAt: string | null;
  /** Chỉ có khi chuyến giao bù còn đang chờ hoặc đang đi. */
  replacementDueAt?: string | null;
}

/** Nhãn là chỉ dẫn, mọi thao tác ghi vẫn được kiểm tra riêng trên máy chủ. */
export function claimTurn(row: Task, side: ClaimSide, role: Role | undefined, isOwner: boolean) {
  if (side === 'buyer') return row.status === 'draft' ? 'Bổ sung và gửi' : '';
  if (side === 'farm') {
    if (row.replacementDueAt) return 'Cần giao bù';
    if (row.status !== 'awaiting_vendor_response') return '';
    return isOwner ? 'Đến lượt vườn' : 'Báo chủ vườn';
  }
  if (row.status === 'under_mediation' && COORDINATOR_ROLES.some((r) => r === role))
    return 'Cần quyết định';
  if (row.status === 'resolved' && FINANCE_ROLES.some((r) => r === role)) return 'Cần quyết toán';
  return '';
}

/** Hạn phản hồi của vòng trước không dùng để xếp thứ tự cho điều phối hay tài chính. */
export function claimPriorityTime(row: Task) {
  const due = row.status === 'awaiting_vendor_response' ? row.vendorResponseDueAt : null;
  return Date.parse(row.replacementDueAt ?? due ?? row.createdAt);
}
