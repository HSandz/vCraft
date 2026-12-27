import { separatePins, type PinBox } from '../village-map/pin-spread';

export const ROUTE_PIN_SIZE = 34;
const ROUTE_PIN_STEM_MIN_SHIFT = 4;

export interface ProjectedRouteStop {
  id: string;
  x: number;
  y: number;
}

export interface RoutePinPlacement {
  dx: number;
  dy: number;
  stemLength: number;
  stemAngleDeg: number;
}

/** Chỉ dịch biểu tượng. Điểm chọn không tham gia phép tính để ghim đứng yên khi đổi điểm. */
export function layoutRoutePins(
  stops: readonly ProjectedRouteStop[],
  options: { gap?: number; maxShift?: number; pinSize?: number } = {},
): Map<string, RoutePinPlacement> {
  const pinSize = options.pinSize ?? ROUTE_PIN_SIZE;
  const pinAnchor = pinSize / 2;
  // Với các điểm trùng khít tọa độ chiếu, tách tâm ban đầu theo trục ngang (±0,5 px)
  // để `separatePins` tách ngang hai điểm cạnh nhau thay vì đẩy một điểm xuống sát thanh bản quyền.
  const groups = new Map<string, number[]>();
  stops.forEach((stop, index) => {
    const key = `${Math.round(stop.x)}:${Math.round(stop.y)}`;
    const list = groups.get(key) ?? [];
    list.push(index);
    groups.set(key, list);
  });

  const seeds = stops.map(() => 0);
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    const mid = (indices.length - 1) / 2;
    indices.forEach((stopIndex, orderInGroup) => {
      seeds[stopIndex] = orderInGroup - mid;
    });
  }

  const boxes: PinBox[] = stops.map((stop, index) => ({
    id: stop.id,
    x: stop.x + seeds[index]!,
    y: stop.y,
    width: pinSize,
    height: pinSize,
    anchorX: pinAnchor,
    anchorY: pinAnchor,
  }));

  const offsets = separatePins(boxes, {
    gap: options.gap ?? 4,
    maxShift: options.maxShift ?? 44,
  });

  const placements = new Map<string, RoutePinPlacement>();
  stops.forEach((stop, index) => {
    const offset = offsets.get(stop.id) ?? { dx: 0, dy: 0 };
    const rawDx = offset.dx + seeds[index]!;
    const rawDy = offset.dy;
    const dx = Math.abs(rawDx) < 0.25 ? 0 : Math.round(rawDx * 10) / 10;
    const dy = Math.abs(rawDy) < 0.25 ? 0 : Math.round(rawDy * 10) / 10;
    const dist = Math.hypot(dx, dy);
    const stemLength = dist >= ROUTE_PIN_STEM_MIN_SHIFT ? Math.round(dist * 10) / 10 : 0;
    const stemAngleDeg =
      stemLength > 0 ? Math.round(((Math.atan2(-dy, -dx) * 180) / Math.PI) * 10) / 10 : 0;
    placements.set(stop.id, {
      dx,
      dy,
      stemLength,
      stemAngleDeg,
    });
  });
  return placements;
}
