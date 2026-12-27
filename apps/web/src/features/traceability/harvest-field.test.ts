import { describe, expect, it } from 'vitest';
import { harvestedValidityMessage, shouldRevealHarvestedDetails } from './harvest-field';

describe('Kiểm tra và mở khối sản lượng thực thu trong form lô', () => {
  it('trả đúng thông báo tiếng Việt cho các lỗi ràng buộc của harvestedQty', () => {
    expect(harvestedValidityMessage({ valid: true })).toBeNull();
    expect(harvestedValidityMessage({ valid: false, rangeUnderflow: true })).toBe(
      'Sản lượng thu hoạch không được âm.',
    );
    expect(harvestedValidityMessage({ valid: false, rangeOverflow: true })).toBe(
      'Sản lượng thực thu tối đa 10.000.000.',
    );
    expect(harvestedValidityMessage({ valid: false, stepMismatch: true })).toBe(
      'Sản lượng thu hoạch thực tế phải là số nguyên.',
    );
    expect(harvestedValidityMessage({ valid: false, badInput: true })).toBe(
      'Sản lượng thu hoạch thực tế phải là số nguyên.',
    );
    expect(harvestedValidityMessage({ valid: false }, 'Giá trị không hợp lệ.')).toBe(
      'Giá trị không hợp lệ.',
    );
    expect(harvestedValidityMessage({ valid: false }, '   ')).toBe(
      'Sản lượng thực thu không hợp lệ.',
    );
  });

  it('tự mở details khi API trả lỗi trường harvestedQty hoặc xung đột tồn giữ chỗ có thực thu', () => {
    expect(
      shouldRevealHarvestedDetails({
        apiHarvestedErrors: ['Sản lượng thu hoạch không được âm.'],
      }),
    ).toBe(true);

    expect(
      shouldRevealHarvestedDetails({
        apiErrorCode: 'BATCH_CAPACITY_BELOW_RESERVED',
        currentValue: '40',
      }),
    ).toBe(true);

    expect(
      shouldRevealHarvestedDetails({
        apiErrorCode: 'BATCH_CAPACITY_BELOW_RESERVED',
        currentValue: '',
        initialHarvestedQty: 80,
      }),
    ).toBe(true);

    expect(
      shouldRevealHarvestedDetails({
        apiErrorCode: 'BATCH_CAPACITY_BELOW_RESERVED',
        currentValue: '',
        initialHarvestedQty: null,
      }),
    ).toBe(false);

    expect(
      shouldRevealHarvestedDetails({
        apiHarvestedErrors: [],
        apiErrorCode: null,
        currentValue: '',
        initialHarvestedQty: null,
      }),
    ).toBe(false);
  });
});
