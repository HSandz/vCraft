import { useEffect, useRef, useState } from 'react';
import { InkIllustration, PaperTexture } from '../../components/ornament';
import { LandmarkIcon } from './landmarks';
import type { Landmark, Pin } from './api';
import styles from './illustrated-map.module.css';

// Tìm ô trống gần tọa độ nhất. Sơ đồ có thể cuộn khi số điểm vượt sức chứa.
function positions(points: { lat: number; lng: number }[], width: number, height: number) {
  const cols = Math.max(1, Math.floor(width / 48));
  const rows = Math.max(Math.ceil(points.length / cols), Math.floor(height / 48), 1);
  const cells = Array.from({ length: rows * cols }, (_, i) => ({
    x: ((i % cols) + 0.5) / cols,
    y: (Math.floor(i / cols) + 0.5) / rows,
  }));
  const lat = points.map((p) => p.lat),
    lng = points.map((p) => p.lng);
  const west = Math.min(...lng),
    north = Math.max(...lat);
  const spanX = Math.max(...lng) - west,
    spanY = north - Math.min(...lat);
  const spots = points.map((p) => {
    const x = spanX ? ((p.lng - west) / spanX) * 0.86 + 0.07 : 0.5;
    const y = spanY ? ((north - p.lat) / spanY) * 0.86 + 0.07 : 0.5;
    const distance = (cell: { x: number; y: number }) =>
      ((cell.x - x) * cols) ** 2 + ((cell.y - y) * rows) ** 2;
    const best = cells.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
    cells.splice(cells.indexOf(best), 1);
    return {
      left: best.x * 100 + '%',
      top: best.y * 100 + '%',
      '--label-x': Math.min(width - 90, Math.max(90, best.x * width)) - best.x * width + 'px',
      '--label-y': best.y * rows * 48 < 112 ? 'calc(100% + 6px)' : 'auto',
    };
  });
  return { spots, minHeight: rows * 48 };
}

export function IllustratedMap({
  pins,
  landmarks,
  selectedPin,
  selectedLandmark,
  onSelectPin,
  onSelectLandmark,
  hover,
  onHover,
}: {
  pins: Pin[];
  landmarks: Landmark[];
  selectedPin: string | null;
  selectedLandmark: string | null;
  onSelectPin: (slug: string) => void;
  onSelectLandmark: (id: string) => void;
  hover: string | null;
  onHover: (slug: string | null) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 320, height: 360 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width)
        setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(viewport.current!);
    return () => observer.disconnect();
  }, []);
  const { spots, minHeight } = positions([...pins, ...landmarks], size.width, size.height);
  return (
    <PaperTexture className={styles.canvas}>
      <div className={styles.viewport} ref={viewport}>
        <div
          className={styles.stage}
          style={{ minHeight }}
          role="region"
          aria-label="Bản đồ minh họa làng hoa Tây Tựu"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 800 560"
            preserveAspectRatio="none"
            className={styles.landscape}
          >
            <defs>
              <pattern
                id="furrows"
                width="13"
                height="13"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(28)"
              >
                <path d="M1 0V13" stroke="currentColor" strokeWidth="2" />
              </pattern>
            </defs>
            <path fill="url(#furrows)" d="M0 0H385L236 220L0 130ZM800 300V560H435L586 342Z" />
            <path
              d="M-20 150Q160 175 260 248T550 315T850 500"
              fill="none"
              stroke="#82a4a4"
              strokeWidth="24"
            />
            <path
              d="M-20 150Q160 175 260 248T550 315T850 500"
              fill="none"
              stroke="white"
              strokeWidth="2"
            />
            <path
              d="M105 600L510 -50M70 8L817 359M290 313L705 583"
              fill="none"
              stroke="#c8ab74"
              strokeWidth="7"
            />
          </svg>
          <InkIllustration name="map-compass" size={82} className={styles.compass} />
          <InkIllustration name="map-greenhouse-cluster" size={195} className={styles.greenhouse} />
          <InkIllustration name="map-lamp-field" size={180} className={styles.field} />
          {pins.map((pin, i) => (
            <button
              key={pin.slug}
              className={styles.pin}
              data-state={pin.visit.state}
              data-hover={hover === pin.slug}
              style={spots[i]}
              aria-pressed={selectedPin === pin.slug}
              aria-label={pin.name + ': ' + pin.visit.label}
              onMouseEnter={() => onHover(pin.slug)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(pin.slug)}
              onBlur={() => onHover(null)}
              onClick={() => onSelectPin(pin.slug)}
            >
              {i + 1}
              <span>
                {pin.name} · {pin.visit.label}
              </span>
            </button>
          ))}
          {landmarks.map((point, i) => (
            <button
              key={point.id}
              className={styles.place}
              style={spots[pins.length + i]}
              aria-pressed={selectedLandmark === point.id}
              aria-label={point.name + ': ' + point.kindLabel}
              onClick={() => onSelectLandmark(point.id)}
            >
              <LandmarkIcon kind={point.kind} />
              <span>{point.name}</span>
            </button>
          ))}
        </div>
      </div>
      <p>Số ghim theo thứ tự danh sách. Vị trí chỉ mang tính minh họa.</p>
    </PaperTexture>
  );
}
