import { describe, expect, it } from 'vitest';
import { cartoTileUrl, usesOsmFallback } from './tile-url';

describe('địa chỉ ô nền bản đồ', () => {
  it('giữ địa chỉ CARTO khi chưa đặt khóa', () => {
    expect(cartoTileUrl(undefined)).toBe(cartoTileUrl('  '));
    expect(cartoTileUrl(undefined)).not.toContain('?');
  });

  it('gắn khóa vào tham số key', () => {
    expect(cartoTileUrl(' ab c ')).toMatch(/\/\{y\}\{r\}\.png\?key=ab%20c$/);
  });
});

describe('lớp nền của bản đồ phụ', () => {
  it('chỉ rơi về OpenStreetMap khi chưa có khóa và bản đồ cho phép', () => {
    expect(usesOsmFallback(undefined, true)).toBe(true);
    expect(usesOsmFallback('  ', true)).toBe(true);
    expect(usesOsmFallback('k', true)).toBe(false);
    expect(usesOsmFallback(undefined, false)).toBe(false);
  });
});
