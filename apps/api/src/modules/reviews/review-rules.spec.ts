import { describe, expect, it } from 'vitest';
import {
  deliveryReferenceDate,
  deriveFarmBadges,
  isWithinReviewWindow,
  REVIEW_WINDOW_DAYS,
} from './review-rules.js';

describe('review-rules', () => {
  it('derives verified, onTime (>=95%), and topRated (>=4.5) badges accurately', () => {
    expect(
      deriveFarmBadges({
        averageRating: 4.49,
        reviewCount: 4,
        completedOrdersCount: 5,
        totalUnitsSold: 500,
        onTimeDeliveryRate: 94.9,
        medianResponseMinutes: 30,
      }),
    ).toEqual({ verified: true, onTime: false, topRated: false });

    expect(
      deriveFarmBadges({
        averageRating: 4.5,
        reviewCount: 1,
        completedOrdersCount: 1,
        totalUnitsSold: 100,
        onTimeDeliveryRate: 95,
        medianResponseMinutes: 15,
      }),
    ).toEqual({ verified: true, onTime: true, topRated: true });
  });

  it('enforces the 14-day review submission window', () => {
    const ref = new Date('2026-11-01T10:00:00Z');
    const within = new Date(ref.getTime() + REVIEW_WINDOW_DAYS * 86_400_000);
    const expired = new Date(ref.getTime() + REVIEW_WINDOW_DAYS * 86_400_000 + 1);
    const before = new Date(ref.getTime() - 1);
    expect(isWithinReviewWindow(ref, within)).toBe(true);
    expect(isWithinReviewWindow(ref, expired)).toBe(false);
    expect(isWithinReviewWindow(ref, before)).toBe(false);
  });

  it('uses receivedAt before deliveredOn before updatedAt as review window anchor', () => {
    const received = new Date('2026-11-10T08:00:00Z');
    const updated = new Date('2026-11-01T08:00:00Z');
    expect(
      deliveryReferenceDate({
        receivedAt: received,
        deliveredOn: '2026-11-05',
        updatedAt: updated,
      }),
    ).toBe(received);
    expect(
      deliveryReferenceDate({ receivedAt: null, deliveredOn: '2026-11-05', updatedAt: updated }),
    ).toEqual(new Date('2026-11-05T00:00:00+07:00'));
    expect(deliveryReferenceDate({ receivedAt: null, deliveredOn: null, updatedAt: updated })).toBe(
      updated,
    );
  });
});
