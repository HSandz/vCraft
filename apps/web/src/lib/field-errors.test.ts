import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import {
  errorSummary,
  fieldAria,
  fieldErrorsFrom,
  isFieldShown,
  nestedFieldErrors,
  normalizeFieldKey,
  parentKey,
  unmatchedFieldMessages,
  withoutField,
} from './field-errors';

const failure = (fields?: Record<string, string[]>) =>
  new ApiError(422, { code: 'VALIDATION_ERROR', message: 'Dữ liệu chưa đúng.', fields });

describe('Lỗi theo trường từ API', () => {
  it('chỉ lấy lỗi từ ApiError có fields và bỏ thông báo rỗng', () => {
    expect(fieldErrorsFrom(new Error('x'))).toEqual({});
    expect(fieldErrorsFrom(failure())).toEqual({});
    expect(fieldErrorsFrom(failure({ title: ['Quá dài.', ' '], note: [] }))).toEqual({
      title: ['Quá dài.'],
    });
  });

  it('chuẩn hóa khóa lồng kiểu ngoặc vuông về dạng chấm', () => {
    expect(normalizeFieldKey('lines[0].quantity')).toBe('lines.0.quantity');
    expect(normalizeFieldKey('lines.0.quantity')).toBe('lines.0.quantity');
    expect(fieldErrorsFrom(failure({ 'lines[1].unit': ['Chọn đơn vị.'] }))).toEqual({
      'lines.1.unit': ['Chọn đơn vị.'],
    });
  });

  it('đổi khóa API sang tên ô trên form và gộp thông báo trùng đích', () => {
    const alias = (key: string) => {
      const match = /^lineItems\.(\d+)\.(\w+)$/.exec(key);
      return match ? `${match[2]}-${match[1]}` : undefined;
    };
    expect(
      fieldErrorsFrom(
        failure({
          'lineItems.1.title': ['Nhập tiêu đề.'],
          lineItems_1: ['bỏ qua'],
          'title-1': ['Trùng đích.'],
        }),
        alias,
      ),
    ).toEqual({ 'title-1': ['Nhập tiêu đề.', 'Trùng đích.'], lineItems_1: ['bỏ qua'] });
  });

  it('tách lỗi của một dòng trong danh sách', () => {
    const errors = { 'lines.0.quantity': ['A'], 'lines.1.quantity': ['B'], note: ['C'] };
    expect(nestedFieldErrors(errors, 'lines.1')).toEqual({ quantity: ['B'] });
    expect(parentKey('lines.1.quantity')).toBe('lines.1');
    expect(parentKey('note')).toBeUndefined();
  });

  it('xóa lỗi một trường mà không đổi object khi không có', () => {
    const errors = { a: ['x'], b: ['y'] };
    expect(withoutField(errors, 'a')).toEqual({ b: ['y'] });
    expect(withoutField(errors, 'zzz')).toBe(errors);
  });

  it('dựng aria-invalid và aria-describedby theo gợi ý và lỗi', () => {
    expect(fieldAria({ title: ['Sai.'] }, 'title', { id: 'f1', hint: true })).toEqual({
      'aria-invalid': true,
      'aria-describedby': 'f1-hint f1-error',
    });
    expect(fieldAria({}, 'title', { id: 'f1' })).toEqual({
      'aria-invalid': false,
      'aria-describedby': undefined,
    });
  });

  it('báo lỗi của trường không có ô hiển thị để đưa vào lỗi chung', () => {
    const element = (attributes: Record<string, string>) =>
      ({
        getAttribute: (name: string) => attributes[name] ?? null,
        hasAttribute: (name: string) => name in attributes,
      }) as unknown as HTMLElement;
    const controls = [
      element({ name: 'title', 'aria-invalid': 'true' }),
      element({ name: 'phone' }),
      element({ name: 'categoryId', type: 'hidden' }),
      element({ 'data-field': 'amount' }),
    ];
    const form = {
      querySelectorAll: (selector: string) =>
        controls.filter((control) =>
          selector.split(', ').some((part) => {
            const [, attribute, value] = /^\[([\w-]+)="(.*)"\]$/.exec(part) ?? [];
            return attribute && control.getAttribute(attribute) === value;
          }),
        ),
    } as unknown as ParentNode;
    expect(isFieldShown(form, 'title')).toBe(true);
    expect(isFieldShown(form, 'phone')).toBe(false);
    expect(isFieldShown(form, 'categoryId')).toBe(true);
    expect(isFieldShown(form, 'amount')).toBe(true);
    expect(isFieldShown(form, 'missing')).toBe(false);
    const errors = {
      title: ['T'],
      phone: ['Số điện thoại sai.'],
      'lines.0.q': ['Dòng 1 sai.'],
      other: ['Dòng 1 sai.'],
    };
    expect(unmatchedFieldMessages(errors, (key) => isFieldShown(form, key))).toEqual([
      'Số điện thoại sai.',
      'Dòng 1 sai.',
    ]);
  });
});

describe('Thông báo lỗi chung', () => {
  it('gộp lý do theo trường vào thông điệp chung và giữ nguyên lỗi thường', () => {
    expect(errorSummary(new Error('Mất kết nối.'))).toBe('Mất kết nối.');
    expect(errorSummary(failure({ body: ['Nhập tin nhắn.'], other: ['Nhập tin nhắn.'] }))).toBe(
      'Dữ liệu chưa đúng. Nhập tin nhắn.',
    );
    expect(errorSummary(failure())).toBe('Dữ liệu chưa đúng.');
  });
});
