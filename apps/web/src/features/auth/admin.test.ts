import { describe, expect, it } from 'vitest';
import { compactEmail } from './admin';

describe('compactEmail (OPS-12)', () => {
  it('giữ nguyên email ngắn và rút gọn giữa chuỗi với email dài không để rơi ký tự đơn lẻ', () => {
    expect(compactEmail('lan@demo.vn', 26)).toBe('lan@demo.vn');
    const long = compactEmail('super-admin@demo.vbloom.example', 26);
    expect(long.length).toBeLessThanOrEqual(26);
    expect(long).toContain('…');
    expect(long.endsWith('example')).toBe(true);
  });
});
