import type { Role } from '../auth/account.entity.js';

export const NOTIFICATION_CATEGORIES = [
  'orders',
  'quotes',
  'payments',
  'messages',
  'disputes',
  'other',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const CATEGORY_PREFIXES: Record<
  Exclude<NotificationCategory, 'other'>,
  readonly string[]
> = {
  orders: ['order', 'allocation', 'reallocation', 'retail_order', 'shipment', 'manifest'],
  quotes: ['request', 'bid', 'plan'],
  payments: ['payment', 'payout', 'refund'],
  messages: ['message'],
  disputes: ['dispute', 'retail_dispute', 'complaint'],
};

export const ALL_KNOWN_PREFIXES: readonly string[] = Object.values(CATEGORY_PREFIXES).flat();

const MEMBER_REVIEW_TYPES = [
  'request.received',
  'request.bid_extended_stale',
  'bid.submitted',
  'bid.revision_requested',
  'plan.sent',
  'allocation.inspection',
  'retail_order.delivered',
  'retail_order.confirmed',
  'retail_order.missing',
  'retail_order.batch_revoked',
  'order.batch_revoked',
  'retail_order.delivery_failed',
  'reallocation.proposed',
  'reallocation.needs_buyer',
  'reallocation.receiver',
  'reallocation.source',
  'payment.receipt_rejected',
  'refund.account_requested',
  'dispute.opened',
  'dispute.reopened',
  'retail_dispute.opened',
  'retail_dispute.contested',
  'tour.reported',
] as const;

const MODERATOR_REVIEW_TYPES = [
  'artisan.submitted',
  'artisan.resubmitted',
  'artisan.contact_requested',
  'artisan.change_requested',
  'review.created',
  'tour.reported',
  'complaint.created',
] as const;

const COORDINATOR_REVIEW_TYPES = [
  'request.coordination',
  'retail_order.missing',
  'retail_order.missing_reminder',
  'retail_order.batch_revoked',
  'order.batch_revoked',
  'reallocation.declined',
  'reallocation.expired',
  'dispute.mediation',
  'dispute.opened',
  'dispute.reopened',
  'retail_dispute.opened',
  'retail_dispute.contested',
  'complaint.created',
  'tour.reported',
] as const;

const FINANCE_REVIEW_TYPES = [
  'payment.review',
  'payment.refund_pending',
  'payment.retail_refund_pending',
  'payment.tour_refund_pending',
  'payout.requested',
  'payout.approved',
  'dispute.mediation',
  'dispute.verdict',
  'retail_dispute.verdict',
] as const;

const SHIPPER_REVIEW_TYPES = [
  'manifest.assigned',
  'allocation.started',
  'shipment.cancelled',
] as const;

const ADMIN_REVIEW_TYPES = [
  'account.privacy_contact',
  ...new Set([...MODERATOR_REVIEW_TYPES, ...COORDINATOR_REVIEW_TYPES, ...FINANCE_REVIEW_TYPES]),
];

/** Danh sách loại thông báo thuộc mục "Cần xem" theo từng vai trò. */
export function reviewTypesForRole(role?: Role): readonly string[] {
  switch (role) {
    case 'moderator':
      return MODERATOR_REVIEW_TYPES;
    case 'coordinator':
      return COORDINATOR_REVIEW_TYPES;
    case 'finance_admin':
      return FINANCE_REVIEW_TYPES;
    case 'shipper':
      return SHIPPER_REVIEW_TYPES;
    case 'admin':
    case 'super_admin':
      return ADMIN_REVIEW_TYPES;
    case 'member':
    default:
      return MEMBER_REVIEW_TYPES;
  }
}

export type LinkedEntityKind = 'order' | 'retail_order' | 'request' | 'dispute' | 'artisan';

const LINK_KINDS: ReadonlyMap<string, LinkedEntityKind> = new Map([
  ['/don-hang', 'order'],
  ['/quan-ly/phan-viec', 'order'],
  ['/quan-tri/don-hang', 'order'],
  ['/don-mua', 'retail_order'],
  ['/quan-ly/don-ban-le', 'retail_order'],
  ['/yeu-cau-bao-gia', 'request'],
  ['/quan-ly/yeu-cau-nhan-duoc', 'request'],
  ['/quan-tri/dieu-phoi', 'request'],
  ['/khieu-nai', 'dispute'],
  ['/khieu-nai/ban-le', 'dispute'],
  ['/quan-ly/khieu-nai', 'dispute'],
  ['/quan-ly/khieu-nai/ban-le', 'dispute'],
  ['/quan-tri/phan-anh', 'dispute'],
  ['/quan-tri/duyet-nha-vuon', 'artisan'],
]);

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export function parseNotificationLink(
  link: string | null | undefined,
): { kind: LinkedEntityKind; id: string } | null {
  const path = link?.split(/[?#]/)[0] ?? '';
  const split = path.lastIndexOf('/');
  const kind = LINK_KINDS.get(path.slice(0, split));
  const id = path.slice(split + 1);
  return kind && UUID_PATTERN.test(id) ? { kind, id: id.toLowerCase() } : null;
}
