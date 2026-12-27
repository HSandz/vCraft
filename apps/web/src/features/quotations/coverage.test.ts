import { describe, expect, it } from 'vitest';
import type { Bid, Plan, RfqLine } from './api';
import {
  canSegmentCoverage,
  coverageHeadline,
  formatLineAllocationNote,
  formatPlanProgress,
  formatPlanShortfall,
  nextStepMentionsActor,
  planProgress,
  planUnitTotals,
  rfqCoverage,
} from './coverage';

function makeBid(overrides: Partial<Bid> & { id: string }): Bid {
  return {
    artisan: { name: 'Nhà vườn A', slug: 'vuon-a' },
    unitPrice: 4000,
    quantity: 1000,
    total: 4_000_000,
    deliverableOn: '2027-01-05',
    validUntil: '2026-12-31',
    note: null,
    status: 'submitted',
    version: 1,
    lateDelivery: false,
    coversRequest: false,
    expiresBeforeDeadline: false,
    ...overrides,
  };
}

const twoLines: RfqLine[] = [
  {
    id: 'l-cuc',
    categoryId: 'c1',
    productId: null,
    variantId: null,
    title: 'Cúc vàng cắt cành',
    quantity: 3000,
    unit: 'canh',
    specNote: null,
  },
  {
    id: 'l-hong',
    categoryId: 'c2',
    productId: null,
    variantId: null,
    title: 'Cây hồng giống Tây Tựu',
    quantity: 200,
    unit: 'cay',
    specNote: null,
  },
];

describe('rfqCoverage & coverageHeadline', () => {
  it('tách riêng khả năng đáp ứng từng loại hoa khác đơn vị và tính đúng tiền dự tính khi ghép vừa đủ', () => {
    const bids = [
      makeBid({
        id: 'b1',
        artisan: { name: 'Vườn cúc Ông Lâm', slug: 'ong-lam' },
        total: 8_000_000,
        deliverableOn: '2027-01-05',
        lineItems: [
          { rfqLineItemId: 'l-cuc', unitPrice: '4000', maxQuantity: 2000, batchId: null },
        ],
      }),
      makeBid({
        id: 'b2',
        artisan: { name: 'Hồng Tây Tựu Bà Hạnh', slug: 'ba-hanh' },
        total: 8_000_000,
        deliverableOn: '2027-01-06',
        lineItems: [
          { rfqLineItemId: 'l-cuc', unitPrice: '4400', maxQuantity: 1000, batchId: null },
          { rfqLineItemId: 'l-hong', unitPrice: '18000', maxQuantity: 200, batchId: null },
        ],
      }),
    ];

    const cov = rfqCoverage({
      title: 'Cúc cắt cành và cây hồng giống',
      quantity: 3000,
      unit: 'canh',
      lineItems: twoLines,
      bids,
    });

    expect(cov.allCovered).toBe(true);
    expect(cov.oversupplied).toBe(false);
    expect(cov.estimate).toBe(16_000_000);
    expect(cov.earliest).toBe('2027-01-05');
    expect(cov.latest).toBe('2027-01-06');
    expect(cov.lines).toHaveLength(2);
    expect(cov.lines[0]).toMatchObject({
      unit: 'canh',
      needed: 3000,
      offered: 3000,
      shortfall: 0,
      surplus: 0,
    });
    expect(cov.lines[1]).toMatchObject({
      unit: 'cay',
      needed: 200,
      offered: 200,
      shortfall: 0,
      surplus: 0,
    });
    expect(coverageHeadline(cov)).toBe('Ghép 2 vườn là đủ cả 2 loại hoa.');
    expect(canSegmentCoverage(cov)).toBe(true);
  });

  it('không tính sẵn giá dự kiến khi dư cung vì tổng tiền phụ thuộc cách chia', () => {
    const bids = [
      makeBid({
        id: 'b1',
        artisan: { name: 'Vườn A', slug: 'a' },
        lineItems: [
          { rfqLineItemId: 'l-cuc', unitPrice: '4000', maxQuantity: 2500, batchId: null },
        ],
      }),
      makeBid({
        id: 'b2',
        artisan: { name: 'Vườn B', slug: 'b' },
        lineItems: [
          { rfqLineItemId: 'l-cuc', unitPrice: '4400', maxQuantity: 1500, batchId: null },
          { rfqLineItemId: 'l-hong', unitPrice: '18000', maxQuantity: 200, batchId: null },
        ],
      }),
    ];

    const cov = rfqCoverage({
      title: 'Đặt sỉ',
      quantity: 3000,
      unit: 'canh',
      lineItems: twoLines,
      bids,
    });

    expect(cov.allCovered).toBe(true);
    expect(cov.oversupplied).toBe(true);
    expect(cov.estimate).toBeNull();
    expect(cov.lines[0]?.surplus).toBe(1000);
    expect(coverageHeadline(cov)).toBe('Các chào giá đủ cả 2 loại hoa, có phần chào vượt nhu cầu.');
  });

  it('bỏ qua chào giá đã rút hoặc hết hiệu lực và tính đúng phần còn thiếu', () => {
    const bids = [
      makeBid({
        id: 'b1',
        status: 'submitted',
        lineItems: [
          { rfqLineItemId: 'l-cuc', unitPrice: '4000', maxQuantity: 1500, batchId: null },
        ],
      }),
      makeBid({
        id: 'b2',
        status: 'withdrawn',
        lineItems: [
          { rfqLineItemId: 'l-cuc', unitPrice: '4000', maxQuantity: 1500, batchId: null },
          { rfqLineItemId: 'l-hong', unitPrice: '18000', maxQuantity: 200, batchId: null },
        ],
      }),
      makeBid({
        id: 'b3',
        status: 'expired',
        lineItems: [
          { rfqLineItemId: 'l-hong', unitPrice: '18000', maxQuantity: 200, batchId: null },
        ],
      }),
    ];

    const cov = rfqCoverage({
      title: 'Đặt sỉ',
      quantity: 3000,
      unit: 'canh',
      lineItems: twoLines,
      bids,
    });

    expect(cov.contributors).toHaveLength(1);
    expect(cov.allCovered).toBe(false);
    expect(cov.lines[0]).toMatchObject({ offered: 1500, shortfall: 1500 });
    expect(cov.lines[1]).toMatchObject({ offered: 0, shortfall: 200 });
    expect(cov.estimate).toBe(6_000_000);
    expect(coverageHeadline(cov)).toBe('Ghép mọi chào giá vẫn thiếu 2/2 loại hoa.');
  });

  it('chuyển sang dạng tổng và bảng so sánh khi có từ 4 vườn, đoạn quá nhỏ hoặc tên quá dài', () => {
    const fourBids = ['a', 'b', 'c', 'd'].map((id) =>
      makeBid({
        id,
        artisan: { name: `Vườn ${id}`, slug: id },
        lineItems: [{ rfqLineItemId: 'l-cuc', unitPrice: '4000', maxQuantity: 750, batchId: null }],
      }),
    );
    expect(
      canSegmentCoverage(
        rfqCoverage({
          title: 'T',
          quantity: 3000,
          unit: 'canh',
          lineItems: twoLines,
          bids: fourBids,
        }),
      ),
    ).toBe(false);

    const tinySegment = [
      makeBid({
        id: 'b1',
        artisan: { name: 'Vườn lớn', slug: 'lon' },
        lineItems: [
          { rfqLineItemId: 'l-cuc', unitPrice: '4000', maxQuantity: 2800, batchId: null },
        ],
      }),
      makeBid({
        id: 'b2',
        artisan: { name: 'Vườn nhỏ', slug: 'nho' },
        lineItems: [{ rfqLineItemId: 'l-cuc', unitPrice: '4000', maxQuantity: 200, batchId: null }],
      }),
    ];
    expect(
      canSegmentCoverage(
        rfqCoverage({
          title: 'T',
          quantity: 3000,
          unit: 'canh',
          lineItems: twoLines,
          bids: tinySegment,
        }),
      ),
    ).toBe(false);

    const longName = [
      makeBid({
        id: 'b1',
        artisan: {
          name: 'Hợp tác xã trồng hoa cúc vàng xuất khẩu làng Tây Tựu Bắc Từ Liêm',
          slug: 'htx',
        },
        lineItems: [
          { rfqLineItemId: 'l-cuc', unitPrice: '4000', maxQuantity: 1500, batchId: null },
        ],
      }),
      makeBid({
        id: 'b2',
        artisan: { name: 'Vườn B', slug: 'b' },
        lineItems: [
          { rfqLineItemId: 'l-cuc', unitPrice: '4000', maxQuantity: 1500, batchId: null },
        ],
      }),
    ];
    expect(
      canSegmentCoverage(
        rfqCoverage({
          title: 'T',
          quantity: 3000,
          unit: 'canh',
          lineItems: twoLines,
          bids: longName,
        }),
      ),
    ).toBe(false);
  });
});

describe('planProgress, formatPlanProgress & planUnitTotals', () => {
  it('hiển thị đúng trạng thái đủ và thiếu cho phương án một dòng', () => {
    const plan: Pick<Plan, 'lines' | 'totalQuantity' | 'totalValue' | 'unit'> = {
      unit: 'canh',
      totalQuantity: 3600,
      totalValue: 14_400_000,
      lines: [
        {
          id: 'p1',
          bidId: 'b1',
          artisan: { name: 'Vườn A', slug: 'a' },
          quantity: 2000,
          bidQuantity: 2000,
          unitPrice: 4000,
          total: 8_000_000,
          deliverableOn: '2027-01-05',
          late: false,
        },
        {
          id: 'p2',
          bidId: 'b2',
          artisan: { name: 'Vườn B', slug: 'b' },
          quantity: 1600,
          bidQuantity: 2000,
          unitPrice: 4000,
          total: 6_400_000,
          deliverableOn: '2027-01-07',
          late: false,
        },
      ],
    };
    const full = planProgress(plan, { quantity: 3600, unit: 'canh' });
    expect(full.complete).toBe(true);
    expect(full.latest).toBe('2027-01-07');
    expect(formatPlanProgress(full)).toBe('3.600/3.600 cành (Đủ)');

    const partial = planProgress(
      { ...plan, totalQuantity: 2400 },
      { quantity: 3600, unit: 'canh' },
    );
    expect(partial.complete).toBe(false);
    expect(formatPlanProgress(partial)).toBe('2.400/3.600 cành (Thiếu 1.200 cành)');
  });

  it('không cộng chéo khác đơn vị cho phương án nhiều dòng', () => {
    const multiPlan: Pick<Plan, 'lines' | 'totalQuantity' | 'totalValue' | 'unit'> = {
      unit: 'canh',
      totalQuantity: 3200,
      totalValue: 16_000_000,
      lines: [
        {
          id: 'p1',
          bidId: 'b1',
          rfqLineItemId: 'l-cuc',
          title: 'Cúc vàng cắt cành',
          unit: 'canh',
          artisan: { name: 'Ông Lâm', slug: 'lam' },
          quantity: 2000,
          bidQuantity: 2000,
          unitPrice: 4000,
          total: 8_000_000,
          deliverableOn: '2027-01-05',
          late: false,
        },
        {
          id: 'p2',
          bidId: 'b2',
          rfqLineItemId: 'l-cuc',
          title: 'Cúc vàng cắt cành',
          unit: 'canh',
          artisan: { name: 'Bà Hạnh', slug: 'hanh' },
          quantity: 1000,
          bidQuantity: 1000,
          unitPrice: 4400,
          total: 4_400_000,
          deliverableOn: '2027-01-06',
          late: false,
        },
        {
          id: 'p3',
          bidId: 'b2',
          rfqLineItemId: 'l-hong',
          title: 'Cây hồng giống Tây Tựu',
          unit: 'cay',
          artisan: { name: 'Bà Hạnh', slug: 'hanh' },
          quantity: 150,
          bidQuantity: 200,
          unitPrice: 18000,
          total: 2_700_000,
          deliverableOn: '2027-01-06',
          late: false,
        },
      ],
    };

    const progress = planProgress(multiPlan, {
      quantity: 3000,
      unit: 'canh',
      lineItems: twoLines,
    });
    expect(progress.complete).toBe(false);
    expect(formatPlanProgress(progress)).toBe(
      'Cúc vàng cắt cành: 3.000/3.000 cành (Đủ) · Cây hồng giống Tây Tựu: 150/200 cây (Thiếu 50 cây)',
    );
    expect(planUnitTotals(multiPlan)).toBe('3.000 cành, 150 cây');
    expect(formatPlanShortfall(progress)).toBe('Cây hồng giống Tây Tựu: 50 cây');
  });

  it('tách phần thiếu theo từng dòng khi nhiều dòng khác đơn vị cùng thiếu và giữ câu một dòng', () => {
    const singlePartial = planProgress(
      { unit: 'bo', totalQuantity: 200, totalValue: 640_000, lines: [] },
      { quantity: 300, unit: 'bo' },
    );
    expect(formatPlanShortfall(singlePartial)).toBe('100 bó');

    const singleFull = planProgress(
      { unit: 'bo', totalQuantity: 300, totalValue: 960_000, lines: [] },
      { quantity: 300, unit: 'bo' },
    );
    expect(formatPlanShortfall(singleFull)).toBeNull();

    const multiBothShort = planProgress(
      {
        unit: 'canh',
        totalQuantity: 2650,
        totalValue: 12_700_000,
        lines: [
          {
            id: 'p1',
            bidId: 'b1',
            rfqLineItemId: 'l-cuc',
            title: 'Cúc vàng cắt cành',
            unit: 'canh',
            artisan: { name: 'Ông Lâm', slug: 'lam' },
            quantity: 2500,
            bidQuantity: 2500,
            unitPrice: 4000,
            total: 10_000_000,
            deliverableOn: '2027-01-05',
            late: false,
          },
          {
            id: 'p2',
            bidId: 'b2',
            rfqLineItemId: 'l-hong',
            title: 'Cây hồng giống Tây Tựu',
            unit: 'cay',
            artisan: { name: 'Bà Hạnh', slug: 'hanh' },
            quantity: 150,
            bidQuantity: 200,
            unitPrice: 18000,
            total: 2_700_000,
            deliverableOn: '2027-01-06',
            late: false,
          },
        ],
      },
      { quantity: 3000, unit: 'canh', lineItems: twoLines },
    );
    expect(formatPlanShortfall(multiBothShort)).toBe(
      'Cúc vàng cắt cành: 500 cành, Cây hồng giống Tây Tựu: 50 cây',
    );
  });

  it('formatLineAllocationNote không báo đủ khi số phân bổ vượt nhu cầu dòng hoa', () => {
    expect(formatLineAllocationNote(2500, 3000)).toEqual({ text: '(thiếu 500)', over: false });
    expect(formatLineAllocationNote(3000, 3000)).toEqual({ text: '(đủ)', over: false });
    expect(formatLineAllocationNote(3500, 3000)).toEqual({ text: '(vượt 500)', over: true });
  });
});

describe('nextStepMentionsActor', () => {
  it('nhận diện chủ thể đã nêu trong câu của API để tránh lặp', () => {
    expect(nextStepMentionsActor('buyer', 'Khách mua kiểm tra rồi gửi yêu cầu tới nhà vườn.')).toBe(
      true,
    );
    expect(
      nextStepMentionsActor(
        'buyer',
        'Hết thời gian nhận chào giá: khách mua chấp nhận một chào giá hoặc nhờ BQL điều phối.',
      ),
    ).toBe(true);
    expect(
      nextStepMentionsActor('artisan', 'Các nhà vườn được nhận xem yêu cầu và gửi chào giá.'),
    ).toBe(true);
    expect(nextStepMentionsActor('admin', 'BQL lập phương án cung ứng từ các chào giá.')).toBe(
      true,
    );
    expect(nextStepMentionsActor('buyer', 'Kiểm tra và xác nhận đơn.')).toBe(false);
    expect(nextStepMentionsActor(null, 'Yêu cầu đã kết thúc.')).toBe(false);
  });
});
