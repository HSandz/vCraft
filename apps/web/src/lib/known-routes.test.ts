import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error script build viết bằng JavaScript thuần, không có khai báo kiểu.
import { knownRoutePatterns } from '../../scripts/known-routes.mjs';

const source = readFileSync(new URL('../app.tsx', import.meta.url), 'utf8');
const patterns = (knownRoutePatterns(source) as string[]).map((pattern) => new RegExp(pattern));
const known = (path: string) => patterns.some((pattern) => pattern.test(path));

describe('knownRoutePatterns', () => {
  it('nhận mọi cách khai route đang dùng trong app.tsx', () => {
    for (const path of [
      '/',
      '/hoa/cuc-vang',
      '/lo/TT-2610-0001',
      '/dang-nhap',
      '/don-mua/1',
      '/quan-ly/phan-viec/1',
      '/quan-tri/tai-chinh',
      '/khieu-nai/ban-le/1',
      '/ve-tham-quan/TTV-2612-4LNT',
    ])
      expect(known(path), path).toBe(true);
  });

  it('không nhận đường dẫn lạ', () => {
    for (const path of ['/khong-ton-tai', '/hoa/a/b', '/quan-tri/khong-co'])
      expect(known(path), path).toBe(false);
  });
});
