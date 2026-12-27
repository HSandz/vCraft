import { describe, expect, it } from 'vitest';
import {
  buildRevisionSummary,
  resolveBidDrawerAction,
  resolveBuyerBidCta,
} from './rfq-lines-model';

const line = (id: string, title: string, unit = 'canh', quantity = 300) => ({
  id,
  categoryId: 'cat-1',
  productId: null,
  variantId: null,
  title,
  quantity,
  unit,
  specNote: null,
});

const bid = (id: string, coversRequest: boolean, status = 'submitted') => ({
  id,
  artisan: { name: 'Vườn Hoa Nhà Phúc', slug: 'vuon-hoa-nha-phuc' },
  unitPrice: 8400,
  quantity: coversRequest ? 300 : 150,
  total: coversRequest ? 2_520_000 : 1_260_000,
  deliverableOn: '2027-02-02',
  validUntil: '2027-02-01',
  note: 'Cắt sáng sớm',
  status,
  version: 1,
  lateDelivery: false,
  coversRequest,
  expiresBeforeDeadline: false,
  lineItems: [
    {
      rfqLineItemId: 'line-1',
      unitPrice: '8400',
      maxQuantity: coversRequest ? 300 : 150,
      batchId: null,
    },
  ],
});

describe('resolveBuyerBidCta (BUY-04)', () => {
  it('dùng "Xem chào giá" và bỏ nút chia loại hoa khi chỉ có 1 loại và 1 chào giá đã đủ', () => {
    const cta = resolveBuyerBidCta(
      {
        status: 'bidding',
        lineItems: [line('line-1', 'Cát tường bó sẵn')],
        bids: [bid('b1', true)],
      },
      false,
    );
    expect(cta).toEqual({ primaryLabel: 'Xem chào giá', splitLabel: null });
  });

  it('dùng "Chia số lượng" khi có 1 loại hoa và nhiều chào giá hoặc chào giá chưa đủ', () => {
    expect(
      resolveBuyerBidCta(
        {
          status: 'bidding',
          lineItems: [line('line-1', 'Cát tường')],
          bids: [bid('b1', false)],
        },
        false,
      ),
    ).toEqual({ primaryLabel: 'Xem chào giá', splitLabel: 'Chia số lượng' });

    expect(
      resolveBuyerBidCta(
        {
          status: 'bidding',
          lineItems: [line('line-1', 'Cát tường')],
          bids: [bid('b1', true), bid('b2', true)],
        },
        false,
      ),
    ).toEqual({ primaryLabel: 'So sánh 2 chào giá', splitLabel: 'Chia số lượng' });
  });

  it('dùng "Chia đơn theo loại hoa" khi nhiều loại và không hiện khối đáp ứng', () => {
    expect(
      resolveBuyerBidCta(
        {
          status: 'bidding',
          lineItems: [line('line-1', 'Cát tường'), line('line-2', 'Hồng đỏ')],
          bids: [bid('b1', false), bid('b2', false)],
        },
        false,
      ),
    ).toEqual({ primaryLabel: 'So sánh 2 chào giá', splitLabel: 'Chia đơn theo loại hoa' });

    expect(
      resolveBuyerBidCta(
        {
          status: 'bidding',
          lineItems: [line('line-1', 'Cát tường'), line('line-2', 'Hồng đỏ')],
          bids: [bid('b1', false), bid('b2', false)],
        },
        true,
      ),
    ).toEqual({ primaryLabel: 'So sánh 2 chào giá', splitLabel: null });
  });

  it('trả null khi không có chào giá hiệu lực', () => {
    expect(
      resolveBuyerBidCta(
        {
          status: 'bidding',
          lineItems: [line('line-1', 'Cát tường')],
          bids: [bid('b1', true, 'withdrawn')],
        },
        false,
      ),
    ).toBeNull();
  });
});

describe('resolveBidDrawerAction (BUY-04)', () => {
  it('không mở ngăn khi chào giá đã đóng nhận và chỉ có ghi chú thuần', () => {
    expect(resolveBidDrawerAction('closed', { status: 'submitted', revision: null })).toBeNull();
  });

  it('mở ngăn đề nghị sửa khi còn đang nhận và chưa có đề nghị', () => {
    expect(resolveBidDrawerAction('receiving', { status: 'submitted', revision: null })).toBe(
      'revise',
    );
  });

  it('mở ngăn xem đề nghị khi đã từng gửi đề nghị sửa', () => {
    expect(
      resolveBidDrawerAction('closed', {
        status: 'submitted',
        revision: {
          status: 'pending',
          bidVersion: 1,
          note: null,
          reason: null,
          targetDeliverableOn: null,
          prices: [],
        },
      }),
    ).toBe('view-revision');
  });
});

describe('buildRevisionSummary (BUY-07)', () => {
  it('tính chính xác đơn giá cũ, giá đề xuất, chênh lệch và tổng tiền mới', () => {
    const summary = buildRevisionSummary(
      {
        unit: 'canh',
        lineItems: [line('line-1', 'Cát tường cuối tuần', 'canh', 3000)],
      },
      {
        unitPrice: 6900,
        quantity: 3000,
        total: 20_700_000,
        deliverableOn: '2027-02-05',
        lineItems: [
          { rfqLineItemId: 'line-1', unitPrice: '6900', maxQuantity: 3000, batchId: null },
        ],
      },
      { 'line-1': 6500 },
      '2027-02-04',
    );

    expect(summary.currentTotal).toBe(20_700_000);
    expect(summary.projectedTotal).toBe(19_500_000);
    expect(summary.totalDelta).toBe(-1_200_000);
    expect(summary.changedPriceCount).toBe(1);
    expect(summary.dateChanged).toBe(true);
    expect(summary.hasAnyChange).toBe(true);
    expect(summary.lines[0]).toMatchObject({
      unitLabel: 'cành',
      currentUnitPrice: 6900,
      targetUnitPrice: 6500,
      unitDelta: -400,
      subtotalDelta: -1_200_000,
    });
  });

  it('không báo thay đổi khi giữ nguyên giá và ngày giao', () => {
    const summary = buildRevisionSummary(
      {
        unit: 'bo',
        lineItems: [line('line-1', 'Ly hồng', 'bo', 50)],
      },
      {
        unitPrice: 120_000,
        quantity: 50,
        total: 6_000_000,
        deliverableOn: '2027-02-05',
        lineItems: [
          { rfqLineItemId: 'line-1', unitPrice: '120000', maxQuantity: 50, batchId: null },
        ],
      },
      { 'line-1': 120_000 },
      '2027-02-05',
    );
    expect(summary.totalDelta).toBe(0);
    expect(summary.changedPriceCount).toBe(0);
    expect(summary.dateChanged).toBe(false);
    expect(summary.hasAnyChange).toBe(false);
  });
});
