import { InkIllustration, PaperTexture } from '../../components/ornament';
import type { Landmark, Pin } from './api';
import styles from './illustrated-map.module.css';

interface Bounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

function computeBounds(pins: Pin[], landmarks: Landmark[]): Bounds {
  const lats = [...pins.map((p) => p.lat), ...landmarks.map((l) => l.lat)];
  const lngs = [...pins.map((p) => p.lng), ...landmarks.map((l) => l.lng)];
  if (!lats.length || !lngs.length) {
    return { minLat: 21.06, maxLat: 21.08, minLng: 105.725, maxLng: 105.75 };
  }
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const latPad = Math.max((maxLat - minLat) * 0.22, 0.004);
  const lngPad = Math.max((maxLng - minLng) * 0.22, 0.005);
  return {
    minLat: minLat - latPad,
    maxLat: maxLat + latPad,
    minLng: minLng - lngPad,
    maxLng: maxLng + lngPad,
  };
}

function projectPoint(lat: number, lng: number, bounds: Bounds) {
  const x = ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * 78 + 11;
  const y = (1 - (lat - bounds.minLat) / (bounds.maxLat - bounds.minLat)) * 74 + 13;
  return {
    left: `${Math.max(10, Math.min(90, x)).toFixed(1)}%`,
    top: `${Math.max(12, Math.min(88, y)).toFixed(1)}%`,
  };
}

const dotClass: Record<Pin['visit']['state'], string> = {
  open: styles.pinOpen,
  closed: styles.pinClosed,
  paused: styles.pinPaused,
  none: styles.pinNone,
};

export function IllustratedMap({
  pins,
  landmarks,
  selectedPin,
  selectedLandmark,
  onSelectPin,
  onSelectLandmark,
}: {
  pins: Pin[];
  landmarks: Landmark[];
  selectedPin: string | null;
  selectedLandmark: string | null;
  onSelectPin: (slug: string) => void;
  onSelectLandmark: (id: string) => void;
}) {
  const bounds = computeBounds(pins, landmarks);

  return (
    <PaperTexture variant="giay-do" className={styles.canvas}>
      <div className={styles.topRow}>
        <div className={styles.cartouche}>
          <InkIllustration name="map-cartouche" size={44} />
          <div>
            <strong>Bản đồ minh họa Tây Tựu</strong>
            <span>Phác họa mực theo vị trí thực tế (TK-11)</span>
          </div>
        </div>
        <InkIllustration name="map-compass" size={56} className={styles.compass} />
      </div>

      <div className={styles.stage} role="region" aria-label="Bản đồ minh họa làng hoa Tây Tựu">
        <div className={styles.riverBand} aria-hidden="true" />
        <div className={styles.sketchDecor} aria-hidden="true">
          <InkIllustration name="map-lamp-field" size={120} className={styles.decorTopLeft} />
          <InkIllustration name="map-lane" size={140} className={styles.decorCenter} />
          <InkIllustration
            name="map-greenhouse-cluster"
            size={120}
            className={styles.decorBottomRight}
          />
        </div>

        {landmarks.map((landmark) => {
          const pos = projectPoint(landmark.lat, landmark.lng, bounds);
          return (
            <button
              key={landmark.id}
              type="button"
              className={styles.landmarkTag}
              style={{ left: pos.left, top: pos.top }}
              aria-pressed={selectedLandmark === landmark.id}
              aria-label={`${landmark.name}: ${landmark.kindLabel}`}
              onClick={() => onSelectLandmark(landmark.id)}
            >
              <span>◆</span>
              <span>{landmark.name}</span>
            </button>
          );
        })}

        {pins.map((pin) => {
          const pos = projectPoint(pin.lat, pin.lng, bounds);
          return (
            <button
              key={pin.slug}
              type="button"
              className={styles.pinBtn}
              style={{ left: pos.left, top: pos.top }}
              aria-pressed={selectedPin === pin.slug}
              aria-label={`${pin.name}: ${pin.visit.label}`}
              onClick={() => onSelectPin(pin.slug)}
            >
              <span
                className={`${styles.pinDot} ${dotClass[pin.visit.state]}`}
                aria-hidden="true"
              />
              <span>{pin.name}</span>
            </button>
          );
        })}
      </div>

      <p className={styles.footnote}>
        Bản đồ minh họa bố trí theo tọa độ thật nhưng không thay thế chỉ đường chi tiết. Bấm ghim để
        mở ngăn thông tin vườn và liên kết Google Maps.
      </p>
    </PaperTexture>
  );
}
