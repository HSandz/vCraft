export interface PinBox {
  id: string;
  /** Projected X coordinate of the marker anchor at the current zoom (px). */
  x: number;
  /** Projected Y coordinate of the marker anchor at the current zoom (px). */
  y: number;
  /** Rendered marker box width in CSS px (>= 24). */
  width: number;
  /** Rendered marker box height in CSS px (>= 24). */
  height: number;
  /** Anchor offset from left edge of marker box (px). */
  anchorX: number;
  /** Anchor offset from top edge of marker box (px). */
  anchorY: number;
  /** Keeps this marker locked at its true geographic anchor (dx = 0, dy = 0). */
  pinned?: boolean;
}

export interface PinOffset {
  dx: number;
  dy: number;
}

export interface SeparatePinsOptions {
  /** Minimum clear gap between neighboring marker boxes in CSS px. */
  gap?: number;
  /** Maximum visual displacement from the true geographic anchor in CSS px. */
  maxShift?: number;
  /** Maximum solver iterations. */
  iterations?: number;
}

/**
 * Tách nhẹ phần hiển thị (theo pixel màn hình) của các ghim có khung chạm chồng nhau
 * mà không đổi tọa độ địa lý thật. Ghim không đụng ai giữ nguyên `(0, 0)`; ghim được gắn
 * `pinned` (đang chọn hoặc xem trước từ danh sách) luôn neo đúng `(0, 0)`.
 */
export function separatePins(
  items: readonly PinBox[],
  options: SeparatePinsOptions = {},
): Map<string, PinOffset> {
  const { gap = 2, maxShift = 40, iterations = 48 } = options;
  const state = items.map((item) => ({ ...item, dx: 0, dy: 0 }));

  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;

    for (let i = 0; i < state.length; i++) {
      for (let j = i + 1; j < state.length; j++) {
        const a = state[i]!;
        const b = state[j]!;
        if (a.pinned && b.pinned) continue;

        const al = a.x + a.dx - a.anchorX;
        const at = a.y + a.dy - a.anchorY;
        const ar = al + a.width;
        const ab = at + a.height;

        const bl = b.x + b.dx - b.anchorX;
        const bt = b.y + b.dy - b.anchorY;
        const br = bl + b.width;
        const bb = bt + b.height;

        const ox = Math.min(ar, br) - Math.max(al, bl) + gap;
        const oy = Math.min(ab, bb) - Math.max(at, bt) + gap;
        if (ox <= 0 || oy <= 0) continue;

        moved = true;
        const acx = al + a.width / 2;
        const acy = at + a.height / 2;
        const bcx = bl + b.width / 2;
        const bcy = bt + b.height / 2;
        let vx = bcx - acx;
        let vy = bcy - acy;

        // Hai ghim trùng khít tọa độ chiếu: tách theo hướng cố định để kết quả luôn tất định.
        if (Math.abs(vx) < 0.01 && Math.abs(vy) < 0.01) {
          vx = (i + j) % 2 === 0 ? 1 : -1;
          vy = -0.5;
        }

        let px = 0;
        let py = 0;
        if (ox < oy) {
          px = (vx >= 0 ? 1 : -1) * ox;
        } else {
          py = (vy >= 0 ? 1 : -1) * oy;
        }

        const aWeight = a.pinned ? 0 : b.pinned ? 1 : 0.5;
        const bWeight = b.pinned ? 0 : a.pinned ? 1 : 0.5;
        a.dx -= px * aWeight;
        a.dy -= py * aWeight;
        b.dx += px * bWeight;
        b.dy += py * bWeight;
      }
    }

    for (const s of state) {
      if (s.pinned) {
        s.dx = 0;
        s.dy = 0;
        continue;
      }
      const dist = Math.hypot(s.dx, s.dy);
      if (dist > maxShift) {
        s.dx = (s.dx / dist) * maxShift;
        s.dy = (s.dy / dist) * maxShift;
      }
    }

    if (!moved) break;
  }

  const offsets = new Map<string, PinOffset>();
  for (const s of state) {
    const dx = Math.abs(s.dx) < 0.25 ? 0 : Math.round(s.dx * 10) / 10;
    const dy = Math.abs(s.dy) < 0.25 ? 0 : Math.round(s.dy * 10) / 10;
    offsets.set(s.id, { dx, dy });
  }
  return offsets;
}
