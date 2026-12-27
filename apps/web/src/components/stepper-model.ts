export interface StepItem {
  key: string;
  label: string;
  note?: string;
  /** Nhãn trạng thái hiển thị khi bước đang thao tác (vd. "Đang xem lại" ở bước cuối biểu mẫu). */
  activeText?: string;
}

export const QUOTATION_STEPS: readonly StepItem[] = [
  { key: 'draft', label: 'Nháp' },
  { key: 'sent', label: 'Đã gửi' },
  { key: 'bidding', label: 'Nhận chào giá' },
  { key: 'accepted', label: 'Đã chốt' },
  { key: 'in_production', label: 'Đang sản xuất' },
  { key: 'delivered', label: 'Đã giao' },
];

export type StepState = 'done' | 'current' | 'completed' | 'upcoming';
export type StepperMode = 'progress' | 'form';

export interface ResolveStepsOptions {
  /**
   * `progress` (mặc định): tiến trình chỉ đọc — bước cuối tự được coi là hoàn tất.
   * `form`: biểu mẫu nhiều bước cần gửi — bước cuối chỉ hoàn tất khi `finished = true` sau xác nhận máy chủ.
   */
  mode?: StepperMode;
  completedText?: string;
}

export function resolveSteps(
  steps: readonly StepItem[],
  currentKey: string,
  finished = false,
  options: ResolveStepsOptions = {},
): { key: string; label: string; note?: string; state: StepState; stateText: string }[] {
  const index = Math.max(
    0,
    steps.findIndex((step) => step.key === currentKey),
  );
  const mode = options.mode ?? 'progress';
  const isTerminal = mode === 'form' ? finished : finished || index === steps.length - 1;
  return steps.map((step, i) => {
    if (i < index) {
      return { ...step, state: 'done', stateText: 'Đã qua' };
    }
    if (i === index) {
      if (isTerminal) {
        return { ...step, state: 'completed', stateText: options.completedText ?? 'Hoàn tất' };
      }
      return { ...step, state: 'current', stateText: step.activeText ?? 'Đang ở bước này' };
    }
    return { ...step, state: 'upcoming', stateText: 'Sắp tới' };
  });
}
