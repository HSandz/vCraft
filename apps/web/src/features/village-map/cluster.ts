import type { Pin } from './api';

export type MapClusterItem =
  | { kind: 'pin'; pin: Pin }
  | { kind: 'cluster'; id: string; lat: number; lng: number; count: number; pins: Pin[] };

/**
 * Gom cụm ghim nhà vườn khi người dùng thu nhỏ bản đồ (`zoom <= 13`).
 * Ở mức phóng mặc định (`zoom >= 14`), giữ nguyên từng ghim riêng lẻ để dễ chọn đúng vườn.
 */
export function clusterPins(pins: Pin[], zoom: number): MapClusterItem[] {
  if (zoom >= 14 || pins.length <= 1) {
    return pins.map((pin) => ({ kind: 'pin', pin }));
  }

  const cellDeg = 0.008 * Math.pow(2, 13 - zoom);
  const buckets = new Map<string, Pin[]>();

  for (const pin of pins) {
    const gx = Math.floor(pin.lng / cellDeg);
    const gy = Math.floor(pin.lat / cellDeg);
    const key = `${gx}:${gy}`;
    const list = buckets.get(key) ?? [];
    list.push(pin);
    buckets.set(key, list);
  }

  const result: MapClusterItem[] = [];
  for (const [key, group] of buckets.entries()) {
    if (group.length === 1) {
      result.push({ kind: 'pin', pin: group[0]! });
      continue;
    }
    const lat = group.reduce((sum, p) => sum + p.lat, 0) / group.length;
    const lng = group.reduce((sum, p) => sum + p.lng, 0) / group.length;
    result.push({
      kind: 'cluster',
      id: `cluster-${key}`,
      lat,
      lng,
      count: group.length,
      pins: group,
    });
  }

  return result;
}
