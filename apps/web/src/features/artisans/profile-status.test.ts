import { describe, expect, it } from 'vitest';
import { buildReviewStepper, getProfileStatusMeta } from './profile-status';

describe('profile-status (FARM-05)', () => {
  it('trả nhãn đồng nhất, không gán Chờ duyệt công khai cho hồ sơ bị từ chối hoặc tạm ngưng', () => {
    const pending = getProfileStatusMeta('pending');
    const rejected = getProfileStatusMeta('rejected');
    const suspended = getProfileStatusMeta('suspended');
    const active = getProfileStatusMeta('active');

    expect(pending.previewBadge).toBe('Chờ duyệt công khai');
    expect(pending.canResubmit).toBe(false);

    expect(rejected.previewBadge).toBe('Hồ sơ bị từ chối');
    expect(rejected.previewTone).toBe('danger');
    expect(rejected.canResubmit).toBe(true);
    expect(rejected.previewBadge).not.toContain('Chờ duyệt');

    expect(suspended.previewBadge).toBe('Đang tạm ngưng');
    expect(suspended.previewTone).toBe('danger');
    expect(suspended.canResubmit).toBe(false);
    expect(suspended.previewBadge).not.toContain('Chờ duyệt');

    expect(active.previewBadge).toBe('BQL xác nhận');
  });

  it('tách bước Cần bổ sung & nộp lại cho hồ sơ bị từ chối thay vì giống hồ sơ đang chờ duyệt', () => {
    const rejectedSteps = buildReviewStepper({
      status: 'rejected',
      submittedAt: '2026-12-20T08:00:00.000Z',
      review: { reason: 'Thiếu ảnh vườn', reviewedAt: '2026-12-22T09:00:00.000Z' },
    });
    expect(rejectedSteps.current).toBe('fix');
    expect(rejectedSteps.steps[1]?.label).toBe('Cần bổ sung & nộp lại');
    expect(rejectedSteps.steps[1]?.note).toContain('Từ chối ngày');

    const pendingSteps = buildReviewStepper({
      status: 'pending',
      submittedAt: '2026-12-20T08:00:00.000Z',
      review: { reason: null, reviewedAt: null },
    });
    expect(pendingSteps.current).toBe('review');
    expect(pendingSteps.steps[1]?.label).toBe('Ban quản lý xem xét');
  });
});
