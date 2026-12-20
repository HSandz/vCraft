import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { ToastCard, type ToastAction, type ToastTone } from '../components/toaster';
import { ApiError } from './api';

/**
 * Thông báo nổi dùng chung (toast). Dùng cho kết quả của một thao tác không thuộc nội dung trang:
 * đã lưu, đã thêm vào giỏ, đã chép, lỗi ghi nền. Lỗi từng trường của form vẫn hiện ngay dưới trường;
 * trạng thái chặn (hết hạn thanh toán, thiếu quyền) vẫn nằm trong trang.
 */
export type NotifyOptions = {
  /** Dòng phụ dưới tiêu đề. */
  description?: ReactNode;
  /** Nút chính, ví dụ “Thanh toán”, “Hoàn tác”. Bấm xong toast tự đóng. */
  action?: ToastAction;
  /** Nút phụ, ví dụ “Xem giỏ”. */
  cancel?: ToastAction;
  /** Cùng `id` thì thay toast đang hiện thay vì thêm mới (ví dụ thêm vào giỏ nhiều lần). */
  id?: string;
  /** Mili giây; mặc định 4,5 giây, lỗi 8 giây. `Infinity` giữ đến khi đóng. */
  duration?: number;
  /** Ảnh nhỏ (URL) thay cho biểu tượng trạng thái. */
  image?: string;
};

function show(tone: ToastTone, title: ReactNode, options: NotifyOptions = {}) {
  const { id, duration, ...card } = options;
  return toast.custom((toastId) => <ToastCard id={toastId} tone={tone} title={title} {...card} />, {
    ...(id && { id }),
    duration: duration ?? (tone === 'error' ? 8000 : undefined),
  });
}

/** Lời lỗi đọc được cho người dùng từ lỗi API hoặc lỗi mạng. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError)
    return 'Không kết nối được máy chủ. Hãy kiểm tra mạng và thử lại.';
  return 'Đã có lỗi xảy ra. Hãy thử lại.';
}

export const notify = {
  success: (title: ReactNode, options?: NotifyOptions) => show('success', title, options),
  info: (title: ReactNode, options?: NotifyOptions) => show('info', title, options),
  warning: (title: ReactNode, options?: NotifyOptions) => show('warning', title, options),
  error: (title: ReactNode, options?: NotifyOptions) => show('error', title, options),
  /** Thông báo trung tính, không biểu tượng trạng thái. */
  message: (title: ReactNode, options?: NotifyOptions) => show('neutral', title, options),
  /** Lỗi từ một lần ghi: tiêu đề là lời của API, kèm nút “Thử lại” nếu truyền `retry`. */
  failure: (error: unknown, retry?: () => void, options?: NotifyOptions) =>
    show('error', errorMessage(error), {
      ...options,
      ...(retry && { action: { label: 'Thử lại', onClick: retry } }),
    }),
  /** Đã chép vào bộ nhớ tạm. */
  copied: (what: string) => show('success', `Đã chép ${what}`, { id: 'clipboard', duration: 2500 }),
  dismiss: (id?: string | number) => toast.dismiss(id),
};
