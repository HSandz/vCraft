import { useId, useRef, type ReactNode } from 'react';
import {
  arcPath,
  monthAngleDeg,
  nextMonthFromKey,
  polarPoint,
  seasonKeyForMonth,
  seasonLabel,
} from './season-wheel-math';
import { seasonRuns } from '../../features/catalog/season';
import styles from './season-wheel.module.css';

export interface SeasonWheelEntry {
  slug: string;
  name: string;
  months: number[];
}

const CENTER = 160;
const BUTTON_RADIUS = 132;
const OUTER_ARC_RADIUS = 104;
const ARC_STEP = 6.5;
const MAX_RINGS = 6;

/**
 * Vòng mùa hoa 12 tháng: mỗi loài hoa chủ lực là một cung màu theo mùa,
 * kim chỉ tháng đang xem và điều khiển được bằng phím mũi tên.
 */
export function SeasonWheel({
  entries,
  month,
  currentMonth,
  onChange,
  children,
  label = 'Chọn tháng xem mùa hoa',
}: {
  entries: SeasonWheelEntry[];
  month: number;
  currentMonth?: number;
  onChange: (month: number) => void;
  label?: string;
  children?: ReactNode;
}) {
  const legendId = useId();
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);

  const visibleEntries = entries
    .filter((entry) => entry.slug !== 'hoa-khac' && entry.months.length > 0)
    .slice(0, MAX_RINGS);

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLButtonElement>) => {
    const next = nextMonthFromKey(index + 1, event.key);
    if (next === null) return;
    event.preventDefault();
    onChange(next);
    buttonsRef.current[next - 1]?.focus();
  };

  const season = seasonKeyForMonth(month);
  const needleRotation = (month - 1) * 30;

  return (
    <div className={styles.wheelWrap}>
      <div
        className={styles.wheelDial}
        role="radiogroup"
        aria-label={label}
        aria-describedby={legendId}
      >
        <svg className={styles.wheelSvg} viewBox="0 0 320 320" aria-hidden="true">
          <circle
            cx={CENTER}
            cy={CENTER}
            r={OUTER_ARC_RADIUS + 8}
            fill="none"
            stroke="var(--paper-warm-line)"
            strokeWidth="1"
          />
          {visibleEntries.map((entry, ringIndex) => {
            const radius = OUTER_ARC_RADIUS - ringIndex * ARC_STEP;
            const active = entry.months.includes(month);
            const runs =
              entry.months.length >= 12 ? [{ start: 1, end: 12 }] : seasonRuns(entry.months);
            return runs.map((run) => {
              const startDeg = monthAngleDeg(run.start) - 10;
              const endDeg =
                run.start === 1 && run.end === 12 && entry.months.length >= 12
                  ? startDeg + 359.5
                  : monthAngleDeg(run.end) + 10 + (run.end < run.start ? 360 : 0);
              return (
                <path
                  key={`${entry.slug}-${run.start}-${run.end}`}
                  d={arcPath(CENTER, CENTER, radius, startDeg, endDeg)}
                  className={`${styles.arc} ${styles[`arc_${ringIndex % 6}`]} ${active ? styles.arcActive : ''}`}
                />
              );
            });
          })}
          <g className={styles.needle} style={{ transform: `rotate(${needleRotation}deg)` }}>
            <line x1={CENTER} y1={CENTER - 64} x2={CENTER} y2={CENTER - 108} />
            <circle cx={CENTER} cy={CENTER - 108} r="3.5" className={styles.needleHub} />
          </g>
        </svg>

        <div className={styles.centerReadout} aria-hidden="true">
          <span className={styles.centerMonth}>Tháng {month}</span>
          <span className={styles.centerSeason}>{seasonLabel(season)}</span>
        </div>

        {Array.from({ length: 12 }, (_, idx) => {
          const m = idx + 1;
          const pos = polarPoint(CENTER, CENTER, BUTTON_RADIUS, monthAngleDeg(m));
          const left = `${(pos.x / 320) * 100}%`;
          const top = `${(pos.y / 320) * 100}%`;
          const selected = m === month;
          const isCurrent = m === currentMonth;
          return (
            <button
              key={m}
              ref={(el) => {
                buttonsRef.current[idx] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-current={isCurrent ? 'date' : undefined}
              aria-label={`Tháng ${m}`}
              tabIndex={selected ? 0 : -1}
              style={{ left, top }}
              className={`${styles.monthButton} ${isCurrent ? styles.monthButtonCurrent : ''}`}
              onClick={() => onChange(m)}
              onKeyDown={(event) => handleKeyDown(idx, event)}
            >
              {m}
            </button>
          );
        })}
      </div>

      <div className={styles.wheelLegend}>
        {children}
        <p id={legendId} className={styles.legendLead}>
          Chọn tháng hoặc dùng phím mũi tên. Các vòng màu minh họa mùa của một số loài.
        </p>
        {visibleEntries.length > 0 && (
          <ul className={styles.legendList}>
            {visibleEntries.map((entry, idx) => (
              <li key={entry.slug} className={styles.legendItem}>
                <span
                  className={`${styles.legendSwatch} ${styles[`swatch_${idx % 6}`]}`}
                  aria-hidden="true"
                />
                <span>{entry.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
