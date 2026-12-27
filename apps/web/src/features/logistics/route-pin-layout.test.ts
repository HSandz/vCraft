import { describe, expect, it } from 'vitest';
import { layoutRoutePins, ROUTE_PIN_SIZE } from './route-pin-layout';

function boxesOverlap(
  a: { x: number; y: number },
  ap: { dx: number; dy: number },
  b: { x: number; y: number },
  bp: { dx: number; dy: number },
) {
  const ox = Math.max(0, ROUTE_PIN_SIZE - Math.abs(a.x + ap.dx - (b.x + bp.dx)));
  const oy = Math.max(0, ROUTE_PIN_SIZE - Math.abs(a.y + ap.dy - (b.y + bp.dy)));
  return ox > 0 && oy > 0;
}

describe('layoutRoutePins', () => {
  it('tách hoàn toàn hai điểm cùng tọa độ (điểm 1 và điểm 6) và gắn đường nối về vị trí gốc', () => {
    const stops = [
      { id: 'stop-1', x: 300, y: 200 },
      { id: 'stop-2', x: 278, y: 161 },
      { id: 'stop-5', x: 257, y: 217 },
      { id: 'stop-6', x: 300, y: 200 },
    ];
    const layout = layoutRoutePins(stops);
    const p1 = layout.get('stop-1')!;
    const p6 = layout.get('stop-6')!;
    expect(boxesOverlap(stops[0]!, p1, stops[3]!, p6)).toBe(false);
    expect(p1.stemLength).toBeGreaterThanOrEqual(4);
    expect(p6.stemLength).toBeGreaterThanOrEqual(4);

    // Không cặp nào đè lên nhau sau khi tách
    for (let i = 0; i < stops.length; i++) {
      for (let j = i + 1; j < stops.length; j++) {
        expect(
          boxesOverlap(stops[i]!, layout.get(stops[i]!.id)!, stops[j]!, layout.get(stops[j]!.id)!),
        ).toBe(false);
      }
    }
  });

  it('giữ nguyên (0, 0) và không vẽ đường nối cho các điểm tách biệt', () => {
    const stops = [
      { id: 'a', x: 100, y: 100 },
      { id: 'b', x: 220, y: 180 },
    ];
    const layout = layoutRoutePins(stops);
    expect(layout.get('a')).toEqual({ dx: 0, dy: 0, stemLength: 0, stemAngleDeg: 0 });
    expect(layout.get('b')).toEqual({ dx: 0, dy: 0, stemLength: 0, stemAngleDeg: 0 });
  });

  it('cho kết quả ổn định giữa các lần gọi và tách ngang đối xứng hai điểm trùng khít', () => {
    const stops = [
      { id: 'stop-1', x: 300, y: 200 },
      { id: 'stop-6', x: 300, y: 200 },
    ];
    const layout = layoutRoutePins(stops);
    expect(layout).toEqual(layoutRoutePins(stops));
    const p1 = layout.get('stop-1')!;
    const p6 = layout.get('stop-6')!;
    expect(p1.dx).toBeLessThan(0);
    expect(p6.dx).toBeGreaterThan(0);
    expect(p1.dx + p6.dx).toBe(0);
    expect(p1.dy).toBe(0);
    expect(p6.dy).toBe(0);
  });
});
