import { describe, expect, it } from 'vitest';
import { isWorkspacePath } from './workspace-path';

describe('isWorkspacePath', () => {
  it('nhận các trang khu làm việc, kể cả trang chi tiết', () => {
    for (const path of [
      '/quan-ly',
      '/quan-ly/lo/42',
      '/quan-tri/don-hang',
      '/hop-thu/7',
      '/tai-khoan',
      '/mo-nha-vuon',
    ])
      expect(isWorkspacePath(path)).toBe(true);
  });
  it('không nhận trang công khai hay đường dẫn chỉ trùng tiền tố', () => {
    for (const path of [
      '/',
      '/hoa',
      '/hoa/cuc',
      '/nha-vuon/abc',
      '/gia-hoa',
      '/quan-lyx',
      '/trai-nghiem/3',
    ])
      expect(isWorkspacePath(path)).toBe(false);
  });
});
