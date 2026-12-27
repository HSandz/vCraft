import { describe, expect, it } from 'vitest';
import { QUOTATION_STEPS, resolveSteps, type StepItem } from './stepper-model';

const FORM_STEPS: readonly StepItem[] = [
  { key: 'flowers', label: 'Hoa và số lượng' },
  { key: 'delivery', label: 'Giao nhận và liên hệ' },
  { key: 'review', label: 'Xem lại và gửi', activeText: 'Đang xem lại' },
];

describe('stepper-model', () => {
  it('marks intermediate quotation state as Đang ở bước này', () => {
    const steps = resolveSteps(QUOTATION_STEPS, 'bidding');
    expect(steps.map((s) => s.state)).toEqual([
      'done',
      'done',
      'current',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    expect(steps[2]?.stateText).toBe('Đang ở bước này');
  });

  it('marks terminal delivered step as Hoàn tất instead of Đang ở bước này', () => {
    const steps = resolveSteps(QUOTATION_STEPS, 'delivered');
    expect(steps.at(-1)?.state).toBe('completed');
    expect(steps.at(-1)?.stateText).toBe('Hoàn tất');
  });

  it('keeps final step of a form stepper in current state until finished is confirmed', () => {
    const reviewing = resolveSteps(FORM_STEPS, 'review', false, {
      mode: 'form',
      completedText: 'Đã gửi',
    });
    expect(reviewing.map((s) => s.state)).toEqual(['done', 'done', 'current']);
    expect(reviewing[2]?.stateText).toBe('Đang xem lại');

    const submitted = resolveSteps(FORM_STEPS, 'review', true, {
      mode: 'form',
      completedText: 'Đã gửi',
    });
    expect(submitted.map((s) => s.state)).toEqual(['done', 'done', 'completed']);
    expect(submitted[2]?.stateText).toBe('Đã gửi');
  });
});
