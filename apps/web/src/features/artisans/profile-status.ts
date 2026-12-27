import type { PillTone } from '../../components/ui';
import type { StepItem } from '../../components/stepper-model';
import { date } from '../../lib/format';
import type { OwnerProfile } from './manage-api';

export type FarmProfileStatus = OwnerProfile['status'];

export interface ProfileStatusMeta {
  title: string;
  previewBadge: string;
  previewTone: PillTone;
  nextStep: string;
  canResubmit: boolean;
}

const STATUS_META: Record<FarmProfileStatus, ProfileStatusMeta> = {
  active: {
    title: 'Hồ sơ đã được duyệt',
    previewBadge: 'BQL xác nhận',
    previewTone: 'success',
    nextStep: 'Hồ sơ đang hoạt động. Bạn có thể cập nhật thông tin công khai và lịch đón khách.',
    canResubmit: false,
  },
  pending: {
    title: 'Đang chờ Ban quản lý duyệt',
    previewBadge: 'Chờ duyệt công khai',
    previewTone: 'warn',
    nextStep:
      'Ban quản lý đang xem ảnh minh chứng. Vườn chưa hiển thị công khai cho tới khi được duyệt; bạn vẫn sửa được thông tin và ảnh bên dưới.',
    canResubmit: false,
  },
  rejected: {
    title: 'Hồ sơ bị từ chối',
    previewBadge: 'Hồ sơ bị từ chối',
    previewTone: 'danger',
    nextStep:
      'Cập nhật lại thông tin đăng ký hoặc ảnh minh chứng theo lý do bên trên, lưu thay đổi rồi bấm “Nộp lại hồ sơ” để Ban quản lý xét duyệt lại.',
    canResubmit: true,
  },
  suspended: {
    title: 'Nhà vườn đang tạm ngưng',
    previewBadge: 'Đang tạm ngưng',
    previewTone: 'danger',
    nextStep:
      'Hồ sơ công khai, sản phẩm và chào giá của vườn đang được ẩn. Tài khoản của bạn vẫn đăng nhập và mua hàng bình thường. Liên hệ Ban quản lý để biết thêm và mở lại nhà vườn.',
    canResubmit: false,
  },
};

/** Nguồn sự thật chung cho biểu ngữ đầu trang, bản xem trước và các bước duyệt hồ sơ (FARM-05). */
export function getProfileStatusMeta(status: FarmProfileStatus): ProfileStatusMeta {
  return STATUS_META[status];
}

export function buildReviewStepper(
  profile: Pick<OwnerProfile, 'status' | 'submittedAt' | 'review'>,
): {
  current: string;
  steps: StepItem[];
} {
  if (profile.status === 'rejected') {
    const rejectedAt = profile.review.reviewedAt ? date(profile.review.reviewedAt) : null;
    return {
      current: 'fix',
      steps: [
        {
          key: 'sent',
          label: 'Đã gửi hồ sơ',
          note: profile.submittedAt ? date(profile.submittedAt) : undefined,
        },
        {
          key: 'fix',
          label: 'Cần bổ sung & nộp lại',
          note: rejectedAt ? `Từ chối ngày ${rejectedAt}` : 'Cần chỉnh sửa theo phản hồi',
        },
        { key: 'approved', label: 'Xét duyệt lại' },
      ],
    };
  }
  return {
    current: 'review',
    steps: [
      {
        key: 'sent',
        label: 'Đã gửi hồ sơ',
        note: profile.submittedAt ? date(profile.submittedAt) : undefined,
      },
      {
        key: 'review',
        label: 'Ban quản lý xem xét',
        note: 'Đang chờ xét duyệt',
      },
      { key: 'approved', label: 'Được duyệt' },
    ],
  };
}
