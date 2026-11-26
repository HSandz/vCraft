import { applyDecorators } from '@nestjs/common';
import { Matches } from 'class-validator';
import { Transform } from 'class-transformer';

/** Cắt khoảng trắng thừa ở hai đầu (chuyển đổi dữ liệu nhập, SRS 8.3). */
export const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Thoát ký tự đại diện `LIKE` (`\`, `%`, `_`) để tìm đúng chuỗi người dùng nhập. */
export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, '\\$&');

/** Chuẩn hóa số điện thoại Việt Nam về dạng 0xxxxxxxxx: bỏ khoảng trắng/dấu, +84 hoặc 84 thành 0. */
export function normalizePhone(value: string): string {
  const compact = value.replace(/[\s.\-()]/g, '');
  if (compact.startsWith('+84')) return `0${compact.slice(3)}`;
  if (/^84\d{9}$/.test(compact)) return `0${compact.slice(2)}`;
  return compact;
}

export const VN_PHONE = /^0(3|5|7|8|9)\d{8}$/;

export const VnPhone = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? normalizePhone(value.trim()) : value,
    ),
    Matches(VN_PHONE, { message: 'Số điện thoại Việt Nam không hợp lệ (ví dụ 0912 345 678).' }),
  );

export const PASSWORD_RULE = /^(?=.*[A-Za-zÀ-ỹ])(?=.*\d).{8,128}$/;
export const PASSWORD_MESSAGE = 'Mật khẩu tối thiểu 8 ký tự, gồm cả chữ và số.';

/** Chuỗi thành số nguyên: nhận "3.200" và "3200" như nhau (NT-TEC-03-4); khác thì giữ nguyên để bị từ chối. */
export const ToInt = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string') return value;
    const text = value.trim().replace(/\s/g, '').replace(/đ$/i, '');
    if (/^\d{1,3}([.,]\d{3})+$/.test(text)) return Number(text.replace(/[.,]/g, ''));
    if (/^\d+$/.test(text)) return Number(text);
    return value;
  });

/** Chuỗi rỗng thành null cho trường tùy chọn. */
export const EmptyToNull = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === '' ? null : value,
  );

import { registerDecorator } from 'class-validator';
import type { ValidationOptions } from 'class-validator';
import { isCalendarDate } from './dates.js';

/** Ngày lịch dạng YYYY-MM-DD, đúng lịch (không nhận 2026-02-31). */
export function IsDay(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isDay',
      target: target.constructor,
      propertyName: propertyName as string,
      options: { message: 'Ngày không hợp lệ (định dạng năm-tháng-ngày).', ...options },
      validator: { validate: (value: unknown) => isCalendarDate(value) },
    });
  };
}
