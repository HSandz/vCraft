import { describe, expect, it } from 'vitest';
import { batchCapacity } from './batch-rules.js';

describe('batchCapacity', () => {
  it('computes availableQty from harvestedQty when present, falling back to expectedQty', () => {
    expect(
      batchCapacity({ expectedQty: 500, harvestedQty: null, reservedQty: 120, deliveredQty: 0 }),
    ).toEqual({
      expectedQty: 500,
      harvestedQty: null,
      reservedQty: 120,
      deliveredQty: 0,
      availableQty: 380,
    });

    expect(
      batchCapacity({ expectedQty: 500, harvestedQty: 420, reservedQty: 120, deliveredQty: 80 }),
    ).toEqual({
      expectedQty: 500,
      harvestedQty: 420,
      reservedQty: 120,
      deliveredQty: 80,
      availableQty: 300,
    });
  });

  it('clamps availableQty at 0 and keeps null for untracked batches', () => {
    expect(
      batchCapacity({ expectedQty: 100, harvestedQty: 90, reservedQty: 100, deliveredQty: 0 })
        .availableQty,
    ).toBe(0);
    expect(
      batchCapacity({ expectedQty: null, harvestedQty: null, reservedQty: 0, deliveredQty: 0 })
        .availableQty,
    ).toBeNull();
  });
});
