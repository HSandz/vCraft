import { Icon } from './icons';
import styles from './quantity-stepper.module.css';

/** Ô số lượng có nút bớt/thêm; vẫn gõ tay được và giữ chữ đang gõ cho đến khi rời ô. */
export function QuantityStepper({
  id,
  name,
  label,
  value,
  onChange,
  min = 1,
  max,
  disabled,
  invalid,
  describedBy,
}: {
  id?: string;
  name?: string;
  /** Tên món để các nút đọc được rõ: "Bớt Cúc pha lê". */
  label: string;
  value: number | '';
  onChange: (value: number | '') => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const current = typeof value === 'number' ? value : min;
  const clamp = (next: number) => Math.max(min, max === undefined ? next : Math.min(max, next));
  return (
    <div className={styles.stepper}>
      <button
        type="button"
        aria-label={`Bớt ${label}`}
        disabled={disabled || current <= min}
        onClick={() => onChange(clamp(current - 1))}
      >
        <Icon name="minus" />
      </button>
      <input
        id={id}
        name={name}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        required
        disabled={disabled}
        aria-label={id ? undefined : `Số lượng ${label}`}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        onChange={(event) => {
          const typed = event.currentTarget.value;
          onChange(typed === '' ? '' : Number(typed));
        }}
        onBlur={() => {
          if (value === '' || value < min) onChange(min);
        }}
      />
      <button
        type="button"
        aria-label={`Thêm ${label}`}
        disabled={disabled || (max !== undefined && current >= max)}
        onClick={() => onChange(clamp(current + 1))}
      >
        <Icon name="plus" />
      </button>
    </div>
  );
}
