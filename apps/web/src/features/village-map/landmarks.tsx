import { Button, Photo } from '../../components/ui';
import { directionsUrl, type Landmark, type LandmarkKind } from './api';
import styles from './map.module.css';

/**
 * Điểm chung của làng trên bản đồ (QT-BD-10, QT-BD-04). Ghim nhà vườn là giọt nước tròn; điểm chung là ô vuông
 * bo góc có biểu tượng theo loại. Tọa độ biểu tượng theo khung 36 × 36.
 */
const glyph: Record<LandmarkKind, string> = {
  market: '<path d="M9 16h18l-2-6H11z"/><path d="M11 16v10h14V16"/>',
  temple: '<path d="M7 16l11-7 11 7z"/><path d="M11 16v9M18 16v9M25 16v9M8 26h20"/>',
  parking: '<path d="M14 27V9h6a5 5 0 0 1 0 10h-6"/>',
  other: '<path d="M18 9l7 9-7 9-7-9z"/>',
};

export function LandmarkIcon({ kind }: { kind: LandmarkKind }) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <rect x="3" y="3" width="30" height="30" rx="7" />
      <g dangerouslySetInnerHTML={{ __html: glyph[kind] }} />
    </svg>
  );
}

/** Chuỗi SVG của ô biểu tượng cho ghim Leaflet. */
export const landmarkSvg = (kind: LandmarkKind) =>
  `<svg class="${styles.landmarkSvg}" viewBox="0 0 36 36" aria-hidden="true"><rect x="3" y="3" width="30" height="30" rx="7"/><g>${glyph[kind]}</g></svg>`;

/** Nội dung popup; dùng textContent để tên và mô tả từ API không trở thành HTML. */
export function landmarkPopup(landmark: Landmark): HTMLElement {
  const popup = document.createElement('div');
  popup.className = styles.popup;
  if (landmark.image) {
    const img = document.createElement('img');
    img.src = landmark.image.thumb;
    img.alt = landmark.name;
    img.loading = 'lazy';
    popup.append(img);
  }
  const heading = document.createElement('strong');
  heading.textContent = landmark.name;
  popup.append(heading);
  for (const value of [
    landmark.kindLabel,
    landmark.description,
    landmark.hours && `Giờ: ${landmark.hours}`,
    landmark.demo && 'Dữ liệu minh họa: vị trí và giờ chưa kiểm chứng với thực tế.',
  ]) {
    if (value) {
      const line = document.createElement('p');
      line.textContent = value;
      popup.append(line);
    }
  }
  const directions = document.createElement('a');
  directions.href = directionsUrl(landmark.lat, landmark.lng);
  directions.target = '_blank';
  directions.rel = 'noreferrer';
  directions.textContent = 'Chỉ đường';
  const actions = document.createElement('div');
  actions.className = styles.popupActions;
  actions.append(directions);
  popup.append(actions);
  return popup;
}

/**
 * Danh sách văn bản của điểm chung (QT-BD-08): dùng được khi bản đồ lỗi và trên màn hình nhỏ. Mỗi dòng có
 * "Chỉ đường" (QT-BD-09) và nút đưa bản đồ tới điểm đó.
 */
export function LandmarkList({
  landmarks,
  selected,
  onSelect,
}: {
  landmarks: Landmark[];
  selected: string | null;
  onSelect: (landmark: Landmark) => void;
}) {
  return (
    <section className={styles.landmarks} aria-labelledby="landmark-list-title">
      <h2 id="landmark-list-title" className={styles.landmarksTitle}>
        Điểm chung của làng · {landmarks.length}
      </h2>
      {landmarks.map((landmark) => (
        <article
          key={landmark.id}
          className={styles.landmarkRow}
          data-selected={landmark.id === selected || undefined}
        >
          <span className={styles.landmarkBadge} aria-hidden="true">
            <LandmarkIcon kind={landmark.kind} />
          </span>
          <div className={styles.rowBody}>
            <h3 className={styles.rowName}>{landmark.name}</h3>
            <span>
              {landmark.kindLabel}
              {landmark.hours && ` · ${landmark.hours}`}
            </span>
            <span className={styles.hours}>{landmark.description}</span>
            {landmark.image && (
              <span className={styles.landmarkPhoto}>
                <Photo media={landmark.image} alt={landmark.name} />
              </span>
            )}
            {landmark.demo && (
              <span className={styles.demoNote}>
                Dữ liệu minh họa, vị trí và giờ cần kiểm chứng với thực tế.
              </span>
            )}
            <span className={styles.landmarkActions}>
              <Button type="button" tone="quiet" onClick={() => onSelect(landmark)}>
                Xem điểm trên bản đồ
              </Button>
              <a href={directionsUrl(landmark.lat, landmark.lng)} target="_blank" rel="noreferrer">
                Chỉ đường<span className={styles.srOnly}> tới {landmark.name}</span>
              </a>
            </span>
          </div>
        </article>
      ))}
    </section>
  );
}
