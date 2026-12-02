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
  return (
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
          <span className={styles.statusText}>{step.note ?? step.stateText}</span>
        </li>
      ))}
    </ol>
  );
}
