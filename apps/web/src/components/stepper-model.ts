export interface StepItem {
  key: string;
  label: string;
  note?: string;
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

export function resolveSteps(
  steps: readonly StepItem[],
  currentKey: string,
  finished = false,
): { key: string; label: string; note?: string; state: StepState; stateText: string }[] {
  const index = Math.max(
    0,
    steps.findIndex((step) => step.key === currentKey),
  );
  const isTerminal = finished || index === steps.length - 1;
  return steps.map((step, i) => {
    if (i < index) {
      return { ...step, state: 'done', stateText: 'Đã qua' };
    }
    if (i === index) {
      if (isTerminal) {
        return { ...step, state: 'completed', stateText: 'Hoàn tất' };
      }
      return { ...step, state: 'current', stateText: 'Đang ở bước này' };
    }
    return { ...step, state: 'upcoming', stateText: 'Sắp tới' };
  });
}
