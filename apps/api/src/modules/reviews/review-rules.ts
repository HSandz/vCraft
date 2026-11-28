export interface FarmMetricsSummary {
  averageRating: number;
  reviewCount: number;
  completedOrdersCount: number;
  totalUnitsSold: number;
  onTimeDeliveryRate: number | null;
  medianResponseMinutes: number | null;
}

export interface FarmBadges {
  verified: boolean;
  onTime: boolean;
  topRated: boolean;
}

export const REVIEW_WINDOW_DAYS = 14;
export const REVIEW_WINDOW_MS = REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export function deriveFarmBadges(metrics: FarmMetricsSummary): FarmBadges {
  return {
    verified: true,
    onTime:
      metrics.completedOrdersCount > 0 &&
      metrics.onTimeDeliveryRate !== null &&
      metrics.onTimeDeliveryRate >= 95,
    topRated: metrics.reviewCount > 0 && metrics.averageRating >= 4.5,
  };
}

export function isWithinReviewWindow(referenceDate: Date, now: Date): boolean {
  const diff = now.getTime() - referenceDate.getTime();
  return diff >= 0 && diff <= REVIEW_WINDOW_MS;
}

export function deliveryReferenceDate(allocation: {
  receivedAt: Date | null;
  deliveredOn: string | null;
  updatedAt: Date;
}): Date {
  if (allocation.receivedAt) return allocation.receivedAt;
  if (allocation.deliveredOn) return new Date(`${allocation.deliveredOn}T00:00:00+07:00`);
  return allocation.updatedAt;
}
