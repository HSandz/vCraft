import { useMinWidth } from '../lib/media-query';
import { Icon } from './icons';
import { QUOTATION_STEPS, resolveSteps, type StepItem, type StepperMode } from './stepper-model';
import styles from './stepper.module.css';

/**
 * Thanh tiến trình theo các bước nghiệp vụ (mặc định: 6 bước máy trạng thái báo giá).
 * - `mode="progress"` (mặc định): tiến trình chỉ đọc, bước cuối tự hiện "Hoàn tất".
 * - `mode="form"`: biểu mẫu cần gửi, bước cuối chỉ hiện hoàn tất sau khi `finished` được xác nhận.
 */
export function Stepper({
  steps = QUOTATION_STEPS,
  current,
  finished = false,
  mode = 'progress',
  completedText,
  label = 'Tiến trình xử lý',
  className = '',
}: {
  steps?: readonly StepItem[];
  current: string;
  finished?: boolean;
  mode?: StepperMode;
  completedText?: string;
  label?: string;
  className?: string;
}) {
  const resolved = resolveSteps(steps, current, finished, { mode, completedText });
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
          {/* Trạng thái mặc định đã thấy qua dấu tích và màu; chữ chỉ hiện rõ khi có chú thích hoặc nhãn riêng. */}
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
  const currentStep = resolved[active]!;
  return (
    <details className={styles.progress}>
      <summary>
        {currentStep.state === 'completed'
          ? currentStep.label === 'Hoàn tất'
            ? currentStep.stateText
            : `${currentStep.stateText} · ${currentStep.label}`
          : currentStep.stateText !== 'Đang ở bước này'
            ? `Bước ${active + 1}/${resolved.length} · ${currentStep.label} · ${currentStep.stateText}`
            : `Bước ${active + 1}/${resolved.length} · ${currentStep.label}`}
      </summary>
      {list}
    </details>
  );
}
