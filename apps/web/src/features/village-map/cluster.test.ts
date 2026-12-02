import { describe, expect, it } from 'vitest';
import { clusterPins } from './cluster';
import type { Pin } from './api';

function makePin(slug: string, lat: number, lng: number): Pin {
  return {
    slug,
    name: slug,
    address: 'Tây Tựu',
    lat,
    lng,
    avatar: null,
    mainCategory: 'Hoa cúc',
    activities: [],
    notes: null,
    visit: {
      state: 'open',
      label: 'Đang mở cửa',
      todayHours: '07:00 – 17:00',
    },
  };
}

describe('clusterPins', () => {
  const samplePins: Pin[] = [
    makePin('vuon-a', 21.0694, 105.7393),
    makePin('vuon-b', 21.0698, 105.7397),
    makePin('vuon-xa', 21.091, 105.762),
  ];

  it('keeps every pin individual at zoom >= 14', () => {
    const items = clusterPins(samplePins, 15);
    expect(items).toHaveLength(3);
    expect(items.every((item) => item.kind === 'pin')).toBe(true);
  });

  it('groups nearby pins into a cluster when zoomed out (zoom <= 13)', () => {
    const items = clusterPins(samplePins, 13);
    const clusters = items.filter((item) => item.kind === 'cluster');
    const singles = items.filter((item) => item.kind === 'pin');
    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.count).toBe(2);
    expect(singles).toHaveLength(1);
    expect(singles[0]?.pin.slug).toBe('vuon-xa');
  });
});
