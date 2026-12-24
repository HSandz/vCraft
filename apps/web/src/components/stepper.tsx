import { useMinWidth } from '../lib/media-query';
import { Icon } from './icons';
import { QUOTATION_STEPS, resolveSteps, type StepItem } from './stepper-model';
import styles from './stepper.module.css';

/**
 * Thanh tiến trình theo các bước nghiệp vụ (mặc định: 6 bước máy trạng thái báo giá).
 * Ở bước cuối đã hoàn tất, nhãn hiển thị "Hoàn tất" thay vì "Đang ở bước này".
 */
export function Stepper({
  steps = QUOTATION_STEPS,
  current,
  finished = false,
  label = 'Tiến trình xử lý',
  className = '',
}: {
  steps?: readonly StepItem[];
  current: string;
  finished?: boolean;
  label?: string;
  className?: string;
}) {
  const resolved = resolveSteps(steps, current, finished);
  const compact = !useMinWidth(768);
  const active = resolved.findIndex(
    (step) => step.state === 'current' || step.state === 'completed',
  );
  const list = (
    <ol className={`${styles.stepper} ${className}`.trim()} aria-label={label}>
      {resolved.map((step, index) => (
        <li
          key={step.key}
          className={`${styles.step} ${styles[step.state]}`}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <div className={styles.head}>
            <span className={styles.badge} aria-hidden="true">
              {step.state === 'done' || step.state === 'completed' ? (
                <Icon name="check" />
              ) : (
                index + 1
              )}
            </span>
            <span className={styles.label}>{step.label}</span>
          </div>
          {/* Trạng thái mặc định đã thấy qua dấu tích và màu; chữ chỉ để đọc màn hình. */}
          <span
            className={
              step.note || (step.state === 'current' && step.stateText !== 'Đang ở bước này')
                ? styles.statusText
                : styles.statusHidden
            }
          >
            {step.note ?? step.stateText}
          </span>
        </li>
      ))}
    </ol>
  );
  if (!compact || active < 0) return list;
  return (
    <details className={styles.progress}>
      <summary>
        {resolved[active].state === 'completed'
          ? resolved[active].label === 'Hoàn tất'
            ? 'Hoàn tất'
            : `Hoàn tất · ${resolved[active].label}`
          : `Bước ${active + 1}/${resolved.length} · ${resolved[active].label}`}
      </summary>
      {list}
    </details>
  );
}
