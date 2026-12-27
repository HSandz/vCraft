import { describe, expect, it } from 'vitest';
import {
  isLotOngoing,
  isPublicLotCode,
  lotDaySummary,
  lotLatestStage,
  lotLeadSentence,
  lotPhase,
  lotPhaseLabel,
} from './lot-phase';

describe('Trạng thái lứa hoa cho khách (QT-TX-10, C-2)', () => {
  const noonVn = new Date('2026-11-17T05:00:00Z'); // 12:00 giờ Việt Nam ngày 17/11/2026

  it('phân biệt ngưỡng 14/15 ngày và không kết luận đã thu hoạch từ ngày dự kiến ở lô chưa đóng', () => {
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-12-02' }, noonVn)).toBe(
      'Đang lớn, dự kiến thu 2/12/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-12-01' }, noonVn)).toBe(
      'Sắp thu hoạch, dự kiến 1/12/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-11-17' }, noonVn)).toBe(
      'Sắp thu hoạch, dự kiến 17/11/2026',
    );
    // QT-TX-10: lô chưa đóng dù đã qua ngày thu dự kiến vẫn không kết luận "Đã thu hoạch".
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-11-16' }, noonVn)).toBe(
      'Lô chưa đóng, qua ngày dự kiến 16/11/2026',
    );
    expect(
      lotPhase(
        { status: 'published', startDate: '2026-11-25', expectedHarvestOn: '2027-01-10' },
        noonVn,
      ),
    ).toBe('Sắp khởi lứa, bắt đầu 25/11/2026');
  });

  it('chuyển ngày đúng nửa đêm giờ Việt Nam (17:00 UTC)', () => {
    const beforeMidnight = new Date('2026-11-17T16:59:59Z'); // 23:59:59 ngày 17/11 VN
    const atMidnight = new Date('2026-11-17T17:00:00Z'); // 00:00:00 ngày 18/11 VN

    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-12-02' }, beforeMidnight)).toBe(
      'Đang lớn, dự kiến thu 2/12/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-12-02' }, atMidnight)).toBe(
      'Sắp thu hoạch, dự kiến 2/12/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-11-17' }, beforeMidnight)).toBe(
      'Sắp thu hoạch, dự kiến 17/11/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-11-17' }, atMidnight)).toBe(
      'Lô chưa đóng, qua ngày dự kiến 17/11/2026',
    );
  });

  it('xử lý lứa đã đóng không lệch ngày đóng sớm và lứa không có ngày thu dự kiến', () => {
    expect(
      lotPhase(
        { status: 'closed', expectedHarvestOn: '2026-11-03', closedAt: '2026-11-14T10:00:00Z' },
        noonVn,
      ),
    ).toBe('Đã hoàn tất 3/11/2026');

    // Lô đóng sớm trước expectedHarvestOn: giữ đúng ngày đóng kể cả khi xem sau ngày dự kiến thu.
    const earlyClosed = {
      status: 'closed',
      expectedHarvestOn: '2026-12-05',
      closedAt: '2026-11-17T18:00:00Z', // 01:00 ngày 18/11 VN
    };
    expect(lotPhase(earlyClosed, noonVn)).toBe('Đã hoàn tất 18/11/2026');
    expect(lotPhase(earlyClosed, new Date('2026-12-26T05:00:00Z'))).toBe('Đã hoàn tất 18/11/2026');

    // Lô đóng nhưng không có closedAt và expectedHarvestOn còn ở tương lai: không hiển thị ngày tương lai.
    expect(
      lotPhase({ status: 'closed', expectedHarvestOn: '2026-12-05', closedAt: null }, noonVn),
    ).toBe('Đã hoàn tất');

    expect(lotPhase({ status: 'published', expectedHarvestOn: null }, noonVn)).toBe(
      'Đang chăm tại vườn',
    );
  });

  it('tạo câu giới thiệu xác minh được, không suy đoán người xem cầm bó hoa hay cắt cành hoa chậu', () => {
    expect(isLotOngoing({ status: 'published', expectedHarvestOn: '2026-11-17' }, noonVn)).toBe(
      true,
    );
    expect(isLotOngoing({ status: 'published', expectedHarvestOn: '2026-11-16' }, noonVn)).toBe(
      false,
    );
    expect(isLotOngoing({ status: 'closed', expectedHarvestOn: '2026-12-01' }, noonVn)).toBe(false);

    expect(
      lotLeadSentence(
        {
          code: 'TT-2606-6515',
          status: 'closed',
          expectedHarvestOn: '2026-11-10',
          name: 'Hồng nhung đỏ lứa tháng 11/2026',
          product: { name: 'Hồng nhung đỏ cắt cành', unit: 'bo' },
          artisan: { name: 'Hồng Tây Tựu Bà Hạnh' },
        },
        noonVn,
      ),
    ).toBe('Nhật ký lứa TT-2606-6515 của Hồng Tây Tựu Bà Hạnh.');

    expect(
      lotLeadSentence(
        {
          code: 'TT-2611-8664',
          status: 'published',
          expectedHarvestOn: '2026-12-10',
          name: 'Thược dược đỏ cánh nhọn chậu 20 cm lứa tháng 12/2026',
          product: { name: 'Thược dược đỏ cánh nhọn', unit: 'chau' },
          artisan: { name: 'Thược dược Chú Bảy' },
        },
        noonVn,
      ),
    ).toBe('Nhật ký lứa TT-2611-8664, đang lớn tại Thược dược Chú Bảy.');

    expect(
      lotLeadSentence(
        {
          code: 'TT-2611-0009',
          status: 'published',
          expectedHarvestOn: '2026-12-10',
          name: 'Ly Sorbonne hồng cây giống lứa tháng 12/2026',
          product: { name: 'Ly Sorbonne hồng cây giống', unit: 'chau' },
          artisan: { name: 'Vườn Hương' },
        },
        noonVn,
      ),
    ).toBe('Nhật ký lứa TT-2611-0009 (cây giống) tại Vườn Hương.');

    // S-4: dùng cùng ngưỡng 14 ngày với lotPhase.
    expect(
      lotLeadSentence(
        {
          status: 'published',
          expectedHarvestOn: '2026-12-02', // +15 ngày
          name: 'Cúc pha lê vàng lứa tháng 12/2026',
          product: { name: 'Cúc pha lê vàng cắt cành', unit: 'canh' },
          artisan: { name: 'Vườn Minh' },
        },
        noonVn,
      ),
    ).toBe('Nhật ký lứa này, đang lớn tại Vườn Minh.');

    expect(
      lotLeadSentence(
        {
          status: 'published',
          expectedHarvestOn: '2026-12-01', // +14 ngày
          name: 'Cúc pha lê vàng lứa tháng 12/2026',
          product: { name: 'Cúc pha lê vàng cắt cành', unit: 'canh' },
          artisan: { name: 'Vườn Minh' },
        },
        noonVn,
      ),
    ).toBe('Nhật ký lứa này, sắp đến kỳ thu hoạch tại Vườn Minh.');

    expect(
      lotLeadSentence(
        {
          status: 'published',
          expectedHarvestOn: '2026-11-17', // +0 ngày
          name: 'Hồng bạch chậu lứa tháng 11/2026',
          product: { name: 'Hồng bạch trồng chậu', unit: 'chau' },
          artisan: { name: 'Vườn Hạnh' },
        },
        noonVn,
      ),
    ).toBe('Nhật ký lứa này (hoa chậu), sắp sẵn sàng tại Vườn Hạnh.');

    expect(
      lotLeadSentence(
        {
          status: 'published',
          expectedHarvestOn: '2026-11-16', // -1 ngày (đã qua ngày dự kiến, chưa đóng)
          name: 'Cúc pha lê vàng lứa tháng 11/2026',
          product: { name: 'Cúc pha lê vàng cắt cành', unit: 'canh' },
          artisan: { name: 'Vườn Minh' },
        },
        noonVn,
      ),
    ).toBe('Nhật ký lứa này của Vườn Minh.');

    expect(
      lotLeadSentence(
        {
          status: 'published',
          expectedHarvestOn: null,
          name: 'Cúc pha lê vàng lứa tháng 12/2026',
          product: { name: 'Cúc pha lê vàng cắt cành', unit: 'canh' },
          artisan: { name: 'Vườn Minh' },
        },
        noonVn,
      ),
    ).toBe('Nhật ký lứa này, đang chăm tại Vườn Minh.');

    expect(
      lotLeadSentence(
        {
          code: 'TT-2612-0001',
          status: 'published',
          startDate: '2026-11-25',
          expectedHarvestOn: '2027-02-01',
          name: 'Thược dược lứa tháng 2/2027',
          product: { name: 'Thược dược', unit: 'chau' },
          artisan: { name: 'Vườn Bảy' },
        },
        noonVn,
      ),
    ).toBe('Kế hoạch lứa TT-2612-0001 tại Vườn Bảy, bắt đầu 25/11/2026.');

    const beforeMidnight = new Date('2026-11-17T16:59:59Z');
    const atMidnight = new Date('2026-11-17T17:00:00Z');
    const boundaryBatch = {
      status: 'published',
      expectedHarvestOn: '2026-12-02',
      name: 'Ly vàng lứa tháng 12/2026',
      product: { name: 'Ly vàng cắt cành', unit: 'canh' },
      artisan: { name: 'Vườn Thư' },
    };
    expect(lotLeadSentence(boundaryBatch, beforeMidnight)).toBe(
      'Nhật ký lứa này, đang lớn tại Vườn Thư.',
    );
    expect(lotLeadSentence(boundaryBatch, atMidnight)).toBe(
      'Nhật ký lứa này, sắp đến kỳ thu hoạch tại Vườn Thư.',
    );
  });

  it('đếm ngày lịch Việt Nam bao gồm ngày bắt đầu, chỉ dừng khi lô đã đóng (QT-TX-10)', () => {
    const dec26Vn = new Date('2026-12-26T05:00:00Z'); // 12:00 VN ngày 26/12/2026

    // Mẫu C: bắt đầu 09/11/2026, xem 26/12/2026 -> ngày thứ 48 (tính cả ngày bắt đầu).
    expect(
      lotDaySummary(
        {
          status: 'published',
          startDate: '2026-11-09',
          expectedHarvestOn: '2027-01-21',
          milestones: [{ doneOn: '2026-11-09' }, { doneOn: '2026-12-19' }],
        },
        dec26Vn,
      ),
    ).toMatchObject({ kind: 'active', eyebrow: 'Ngày thứ', value: '48', unit: null, days: 48 });

    // Cùng ngày bắt đầu là ngày thứ 1.
    expect(
      lotDaySummary(
        { status: 'published', startDate: '2026-12-26', expectedHarvestOn: '2027-02-20' },
        dec26Vn,
      ),
    ).toMatchObject({ kind: 'active', eyebrow: 'Ngày thứ', value: '1', days: 1 });

    // Chuyển ngày đúng 00:00 giờ Việt Nam (17:00 UTC).
    const beforeMidnight = new Date('2026-12-25T16:59:59Z'); // 23:59:59 ngày 25/12 VN
    const atMidnight = new Date('2026-12-25T17:00:00Z'); // 00:00:00 ngày 26/12 VN
    expect(
      lotDaySummary(
        { status: 'published', startDate: '2026-11-09', expectedHarvestOn: '2027-01-21' },
        beforeMidnight,
      ).days,
    ).toBe(47);
    expect(
      lotDaySummary(
        { status: 'published', startDate: '2026-11-09', expectedHarvestOn: '2027-01-21' },
        atMidnight,
      ).days,
    ).toBe(48);

    // Lô tương lai: không hiện ngày âm hay ngày 0/1.
    expect(
      lotDaySummary(
        { status: 'published', startDate: '2027-01-10', expectedHarvestOn: '2027-03-20' },
        dec26Vn,
      ),
    ).toMatchObject({
      kind: 'upcoming',
      eyebrow: 'Bắt đầu sau',
      value: '15',
      unit: 'ngày',
      days: null,
    });

    // Lô đã đóng: dừng đếm tại ngày kết thúc thực tế, không cộng tiếp tới hôm nay.
    expect(
      lotDaySummary(
        {
          status: 'closed',
          startDate: '2026-08-22',
          expectedHarvestOn: '2026-11-03',
          closedAt: '2026-11-18T05:00:00Z',
          milestones: [{ doneOn: '2026-11-03' }],
        },
        dec26Vn,
      ),
    ).toMatchObject({
      kind: 'ended',
      eyebrow: 'Lô đã đóng',
      value: '74',
      unit: 'ngày',
      days: 74,
    });

    // Lô đóng sớm trước ngày dự kiến thu: giữ nguyên ngày đóng kể cả sau ngày dự kiến thu.
    expect(
      lotDaySummary(
        {
          status: 'closed',
          startDate: '2026-11-01',
          expectedHarvestOn: '2026-12-05',
          closedAt: '2026-11-17T18:00:00Z', // 01:00 ngày 18/11 VN
        },
        dec26Vn,
      ),
    ).toMatchObject({
      kind: 'ended',
      eyebrow: 'Lô đã đóng',
      value: '18',
      unit: 'ngày',
      days: 18,
    });

    // QT-TX-10 & PUB-06: lô chưa đóng dù đã qua expectedHarvestOn nêu rõ "Lô chưa đóng", không kết luận "Đã thu hoạch".
    const openPastExpected = lotDaySummary(
      {
        status: 'published',
        startDate: '2026-10-01',
        expectedHarvestOn: '2026-12-10',
        milestones: [{ doneOn: '2026-12-10' }],
      },
      dec26Vn,
    );
    expect(openPastExpected).toMatchObject({
      kind: 'active',
      eyebrow: 'Lô chưa đóng',
      value: '87',
      unit: 'ngày',
      days: 87,
    });
    expect(openPastExpected.ariaLabel).not.toMatch(/đã thu/i);

    // Lô đóng không có closedAt và expectedHarvestOn còn ở tương lai: không lấy ngày tương lai.
    expect(
      lotDaySummary(
        {
          status: 'closed',
          startDate: '2026-12-01',
          expectedHarvestOn: '2027-02-01',
          closedAt: null,
        },
        dec26Vn,
      ),
    ).toMatchObject({
      kind: 'ended',
      eyebrow: 'Trạng thái',
      value: 'Đã đóng',
      days: null,
    });

    // Lô đóng trước ngày bắt đầu (dữ liệu lệch): không ra số âm.
    expect(
      lotDaySummary(
        {
          status: 'closed',
          startDate: '2026-12-20',
          closedAt: '2026-12-10T05:00:00Z',
        },
        dec26Vn,
      ),
    ).toMatchObject({
      kind: 'ended',
      eyebrow: 'Trạng thái',
      value: 'Đã đóng',
      days: null,
    });
  });

  it('trả nhãn pha ngắn tuân QT-TX-10 và phân biệt hoa cắt cành, hoa chậu, cây giống', () => {
    expect(
      lotPhaseLabel(
        { status: 'published', startDate: '2026-11-25', expectedHarvestOn: '2027-01-10' },
        noonVn,
      ),
    ).toBe('Sắp khởi lứa');
    expect(
      lotPhaseLabel(
        { status: 'published', startDate: '2026-10-01', expectedHarvestOn: '2026-12-10' },
        noonVn,
      ),
    ).toBe('Đang lớn');
    expect(
      lotPhaseLabel(
        { status: 'published', startDate: '2026-10-01', expectedHarvestOn: '2026-11-25' },
        noonVn,
      ),
    ).toBe('Sắp thu hoạch');
    // QT-TX-10 & PUB-06: lô chưa đóng khi qua ngày dự kiến hoặc đã có nhật ký đóng gói hiển thị "Lô chưa đóng".
    expect(
      lotPhaseLabel(
        { status: 'published', startDate: '2026-08-01', expectedHarvestOn: '2026-10-15' },
        noonVn,
      ),
    ).toBe('Lô chưa đóng');
    expect(
      lotPhaseLabel(
        {
          status: 'published',
          startDate: '2026-09-27',
          expectedHarvestOn: '2026-12-20',
          milestones: [
            { stage: 'Xuống giống', doneOn: '2026-09-27' },
            { stage: 'Phân loại, bó, đóng gói', doneOn: '2026-12-14' },
          ],
        },
        new Date('2026-12-15T05:00:00Z'),
      ),
    ).toBe('Lô chưa đóng');
    // Lô đã đóng hiển thị "Lô đã hoàn tất" theo QT-TX-10 / NT-TRC-01-5.
    expect(lotPhaseLabel({ status: 'closed', expectedHarvestOn: '2026-12-10' }, noonVn)).toBe(
      'Lô đã hoàn tất',
    );

    // Hoa chậu: sắp sẵn sàng thay vì sắp thu hoạch, quá ngày dự kiến nêu rõ "Lô chưa đóng".
    const potted = {
      status: 'published',
      startDate: '2026-10-01',
      name: 'Thược dược chậu 20 cm',
      product: { name: 'Thược dược trồng chậu', unit: 'chau' },
    };
    expect(lotPhaseLabel({ ...potted, expectedHarvestOn: '2026-11-25' }, noonVn)).toBe(
      'Sắp sẵn sàng',
    );
    expect(lotPhaseLabel({ ...potted, expectedHarvestOn: '2026-10-15' }, noonVn)).toBe(
      'Lô chưa đóng',
    );

    // Cây giống: đang ươm tại vườn và sắp xuất vườn thay vì cắt cành/thu hoạch.
    const seedling = {
      status: 'published',
      startDate: '2026-10-01',
      name: 'Ly Sorbonne hồng cây giống',
      product: { name: 'Ly Sorbonne hồng cây giống', unit: 'cay' },
    };
    expect(lotPhaseLabel({ ...seedling, expectedHarvestOn: '2026-12-10' }, noonVn)).toBe(
      'Đang ươm tại vườn',
    );
    expect(lotPhaseLabel({ ...seedling, expectedHarvestOn: '2026-11-25' }, noonVn)).toBe(
      'Sắp xuất vườn',
    );
    expect(lotPhaseLabel({ ...seedling, expectedHarvestOn: '2026-10-15' }, noonVn)).toBe(
      'Lô chưa đóng',
    );
    expect(lotPhaseLabel({ ...seedling, status: 'closed', expectedHarvestOn: null }, noonVn)).toBe(
      'Lô đã hoàn tất',
    );
  });

  it('tách công đoạn ghi nhận gần nhất và chỉ nhắc lại mã lô hợp lệ ở màn hình thu hồi (PUB-06)', () => {
    expect(
      lotLatestStage(
        [
          { stage: 'Xuống giống', doneOn: '2026-09-27' },
          { stage: 'Phân loại, bó, đóng gói', doneOn: '2026-12-14' },
        ],
        '2026-09-27',
      ),
    ).toEqual({
      stage: 'Phân loại, bó, đóng gói',
      doneOn: '2026-12-14',
      day: 79,
    });
    expect(lotLatestStage([], '2026-09-27')).toBeNull();

    expect(isPublicLotCode('TT-2608-4285')).toBe(true);
    expect(isPublicLotCode('tt-demo-2611-0001')).toBe(true);
    expect(isPublicLotCode('<script>alert(1)</script>')).toBe(false);
    expect(isPublicLotCode('')).toBe(false);
  });
});
