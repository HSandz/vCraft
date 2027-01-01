import { describe, expect, it } from 'vitest';
import type { BatchBoardResponse } from '../traceability/manage-api';
import {
  buildLotBarSegments,
  flowerSeasonLabel,
  jobDeadline,
  pickQuickJournalLot,
  pickTodayPriority,
} from './farm-overview-model';
import type { ArtisanWork } from './work-items';

function makeWork(overrides: Partial<ArtisanWork> = {}): ArtisanWork {
  return {
    today: '2026-12-26',
    awaitingBid: { total: 0, items: [] },
    allocations: { total: 0, items: [] },
    draftBatches: { total: 0, items: [] },
    reallocations: { total: 0, items: [] },
    activeBatches: [],
    todayToursCount: 0,
    ...overrides,
  };
}

describe('farm-overview-model', () => {
  it('phân biệt ngày cam kết, lịch giao và thời hạn giao bù ở múi giờ Việt Nam', () => {
    const trip = {
      id: 't',
      kind: 'shipment',
      code: 'YC-01',
      title: 'Hoa hồng',
      action: 'dispatch',
      state: 'action',
      late: false,
      dueAt: '2026-12-31T20:00:00Z',
    } as const;
    expect(jobDeadline({ ...trip, dueKind: 'commitment' })).toBe('Ngày cam kết 01/01/2027');
    expect(jobDeadline({ ...trip, dueKind: 'scheduled' })).toBe('Hẹn giao 03:00 01/01/2027');
    expect(jobDeadline({ ...trip, dueKind: 'replacement' })).toBe('Hạn giao bù 03:00 01/01/2027');
  });
  it('lấy hạn sớm nhất có thể làm, không thúc giao khi chờ trả đủ', () => {
    const work = makeWork({
      operations: [
        {
          id: 'retail',
          title: 'Hoa hồng',
          kind: 'retail',
          state: 'action',
          code: 'BL',
          dueAt: '2026-12-26T12:00:00+07:00',
          late: false,
          action: 'prepare',
        },
        {
          id: 'ship',
          title: 'Chờ trả đủ',
          kind: 'shipment',
          state: 'waiting',
          code: 'YC',
          dueAt: '2026-12-26T06:00:00+07:00',
          late: false,
          action: 'balance',
        },
      ],
      awaitingBid: {
        total: 1,
        items: [
          {
            id: 'bid',
            title: 'Cúc chào giá',
            unit: 'canh',
            quantity: 30,
            code: 'YC',
            neededOn: null,
            bidDeadline: '2026-12-26T08:00:00+07:00',
          },
        ],
      },
    });
    expect(pickTodayPriority(work).to).toBe('/quan-ly/yeu-cau-nhan-duoc/bid');
    work.awaitingBid = { total: 0, items: [] };
    expect(pickTodayPriority(work).to).toBe('/quan-ly/don-ban-le/retail');
    work.operations = work.operations!.slice(1);
    expect(pickTodayPriority(work).title).toBe('Chờ khách trả đủ');
  });

  it('xác định đúng vụ hoa Tây Tựu theo tháng', () => {
    expect(flowerSeasonLabel('2026-12-26')).toBe('VỤ ĐÔNG XUÂN');
    expect(flowerSeasonLabel('2026-01-15')).toBe('VỤ ĐÔNG XUÂN');
    expect(flowerSeasonLabel('2026-04-10')).toBe('VỤ XUÂN HÈ');
    expect(flowerSeasonLabel('2026-09-02')).toBe('VỤ THU ĐÔNG');
  });

  it('ưu tiên phần việc quá hạn lên đầu với nút Mở phần việc', () => {
    const work = makeWork({
      allocations: {
        total: 2,
        items: [
          {
            id: 'a-2',
            orderId: 'o-2',
            code: 'YC-2612-5318',
            title: 'Hoa cúc đầu tuần',
            status: 'in_production',
            quantity: 200,
            unit: 'canh',
            committedOn: '2027-01-09',
            late: false,
          },
          {
            id: 'a-1',
            orderId: 'o-1',
            code: 'YC-2612-1121',
            title: 'Cát tường ngày giỗ',
            status: 'in_production',
            quantity: 1000,
            unit: 'canh',
            committedOn: '2026-12-25',
            late: true,
          },
        ],
      },
    });
    const priority = pickTodayPriority(work);
    expect(priority.urgent).toBe(true);
    expect(priority.title).toContain('1.000 cành');
    expect(priority.subject).toBe('Cát tường ngày giỗ');
    expect(priority.meta).toContain('25/12/2026');
    expect(priority.meta).toContain('YC-2612-1121');
    expect(priority.to).toBe('/quan-ly/phan-viec/o-1');
  });

  it('chuyển dần sang chào giá, lượt tham quan hôm nay, lô nháp hoặc trạng thái rảnh', () => {
    const bidPriority = pickTodayPriority(
      makeWork({
        awaitingBid: {
          total: 1,
          items: [
            {
              id: 'rfq-1',
              code: 'YC-2612-8663',
              title: 'Cát tường cuối năm',
              quantity: 1500,
              unit: 'canh',
              neededOn: '2027-01-31',
              bidDeadline: '2027-01-15T10:00:00.000Z',
            },
          ],
        },
      }),
    );
    expect(bidPriority.to).toBe('/quan-ly/yeu-cau-nhan-duoc/rfq-1');
    expect(bidPriority.urgent).toBe(false);

    const tourPriority = pickTodayPriority(makeWork({ todayToursCount: 3 }));
    expect(tourPriority.to).toBe('/quan-ly/tham-quan');
    expect(tourPriority.title).toContain('3 lượt khách');

    const idlePriority = pickTodayPriority(makeWork());
    expect(idlePriority.to).toBe('/quan-ly/lo?xem=bang');
  });

  it('tạo dải tỷ lệ toàn vườn và tách riêng lô bị thu hồi', () => {
    const board: BatchBoardResponse = {
      total: 34,
      truncated: false,
      stageCounts: {
        'lam-dat': 0,
        'xuong-giong': 3,
        'cham-soc': 1,
        no: 0,
        'thu-hoach': 0,
        'da-ban': 29,
        'thu-hoi': 1,
      },
      items: [],
    };
    const segments = buildLotBarSegments(board);
    expect(segments.map((s) => [s.key, s.count, s.revoked])).toEqual([
      ['xuong-giong', 3, false],
      ['cham-soc', 1, false],
      ['da-ban', 29, false],
      ['thu-hoi', 1, true],
    ]);
    expect(segments.reduce((sum, s) => sum + s.count, 0)).toBe(34);
  });

  it('chọn đúng lô có thể ghi nhật ký kèm liên kết #ghi-moc', () => {
    const lot = pickQuickJournalLot(
      makeWork({
        activeBatches: [
          {
            id: 'b-1',
            code: 'TT-2611-9561',
            name: 'Cúc pha lê trắng',
            productName: 'Cúc pha lê trắng',
            status: 'published',
            startDate: '2026-10-01',
            expectedHarvestOn: '2026-12-20',
            milestoneCount: 4,
            latestStage: 'Chăm sóc',
            latestMilestoneOn: '2026-12-25',
            latestPhoto: null,
          },
        ],
      }),
      undefined,
    );
    expect(lot?.to).toBe('/quan-ly/lo/b-1#ghi-moc');
    expect(lot?.meta).toContain('TT-2611-9561');
  });
});
