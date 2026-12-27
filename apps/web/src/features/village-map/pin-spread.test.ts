import { describe, expect, it } from 'vitest';
import { separatePins, type PinBox } from './pin-spread';

function overlapArea(
  a: PinBox,
  ao: { dx: number; dy: number },
  b: PinBox,
  bo: { dx: number; dy: number },
) {
  const al = a.x + ao.dx - a.anchorX;
  const at = a.y + ao.dy - a.anchorY;
  const bl = b.x + bo.dx - b.anchorX;
  const bt = b.y + bo.dy - b.anchorY;
  const ox = Math.max(0, Math.min(al + a.width, bl + b.width) - Math.max(al, bl));
  const oy = Math.max(0, Math.min(at + a.height, bt + b.height) - Math.max(at, bt));
  return ox * oy;
}

describe('separatePins', () => {
  it('giữ nguyên (0, 0) cho các ghim không chồng lấn', () => {
    const pins: PinBox[] = [
      { id: 'a', x: 100, y: 100, width: 36, height: 44, anchorX: 18, anchorY: 44 },
      { id: 'b', x: 220, y: 100, width: 36, height: 44, anchorX: 18, anchorY: 44 },
      { id: 'c', x: 160, y: 200, width: 32, height: 32, anchorX: 16, anchorY: 16 },
    ];
    const offsets = separatePins(pins);
    expect(offsets.get('a')).toEqual({ dx: 0, dy: 0 });
    expect(offsets.get('b')).toEqual({ dx: 0, dy: 0 });
    expect(offsets.get('c')).toEqual({ dx: 0, dy: 0 });
  });

  it('tách sạch hai ghim chồng nhau mà chỉ dịch tối thiểu', () => {
    const pins: PinBox[] = [
      { id: 'farm', x: 200, y: 200, width: 36, height: 44, anchorX: 18, anchorY: 44 },
      { id: 'parking', x: 190, y: 192, width: 32, height: 32, anchorX: 16, anchorY: 16 },
    ];
    const offsets = separatePins(pins);
    const fo = offsets.get('farm')!;
    const po = offsets.get('parking')!;
    expect(overlapArea(pins[0]!, fo, pins[1]!, po)).toBe(0);
    expect(Math.hypot(fo.dx, fo.dy)).toBeLessThan(20);
    expect(Math.hypot(po.dx, po.dy)).toBeLessThan(20);
  });

  it('luôn neo đúng (0, 0) cho ghim được đánh dấu pinned', () => {
    const pins: PinBox[] = [
      {
        id: 'selected',
        x: 200,
        y: 200,
        width: 36,
        height: 44,
        anchorX: 18,
        anchorY: 44,
        pinned: true,
      },
      { id: 'other', x: 195, y: 196, width: 32, height: 32, anchorX: 16, anchorY: 16 },
    ];
    const offsets = separatePins(pins);
    expect(offsets.get('selected')).toEqual({ dx: 0, dy: 0 });
    expect(overlapArea(pins[0]!, offsets.get('selected')!, pins[1]!, offsets.get('other')!)).toBe(
      0,
    );
  });

  it('tách tất định hai ghim trùng khít tọa độ chiếu và tôn trọng maxShift', () => {
    const pins: PinBox[] = [
      { id: 'p1', x: 150, y: 150, width: 28, height: 34, anchorX: 14, anchorY: 34 },
      { id: 'p2', x: 150, y: 150, width: 28, height: 34, anchorX: 14, anchorY: 34 },
    ];
    const first = separatePins(pins, { maxShift: 24 });
    const second = separatePins(pins, { maxShift: 24 });
    expect(first).toEqual(second);
    expect(overlapArea(pins[0]!, first.get('p1')!, pins[1]!, first.get('p2')!)).toBe(0);
    for (const offset of first.values()) {
      expect(Math.hypot(offset.dx, offset.dy)).toBeLessThanOrEqual(24.1);
    }
  });
});
