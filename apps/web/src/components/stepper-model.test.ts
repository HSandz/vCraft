import { describe, expect, it } from 'vitest';
import { QUOTATION_STEPS, resolveSteps } from './stepper-model';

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
});
