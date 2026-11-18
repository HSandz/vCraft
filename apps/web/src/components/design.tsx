import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Radio } from './controls';
import { date, money } from '../lib/format';
import styles from './design.module.css';

export function Chip({
  children,
  selected,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return (
    <button
      {...props}
      type="button"
      aria-pressed={selected}
      className={`${styles.chip} ${selected ? styles.selected : ''} ${props.className ?? ''}`}
    >
      {children}
    </button>
  );
}
export function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.segmented}>
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <Radio
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function Sheet({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} className={styles.sheet} aria-labelledby={id} onClose={onClose}>
      <div className={styles.sheetTitle}>
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          ref={(element) => element?.setAttribute('autofocus', '')}
          aria-label="Đóng bộ lọc"
          onClick={() => ref.current?.close()}
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
export const statusSymbols = {
  open: '●',
  closed: '◷',
  paused: 'Ⅱ',
  none: '○',
  growing: '●',
};
export function StatusDot({
  state,
  children,
}: {
  state: keyof typeof statusSymbols;
  children: ReactNode;
}) {
  return (
    <span className={`${styles.status} ${styles[state]}`}>
      <span aria-hidden="true">{statusSymbols[state]}</span>
      {children}
    </span>
  );
}
export function PriceTag({
  price,
  unit,
  updatedAt,
}: {
  price: number | null;
  unit: string;
  updatedAt?: string | null;
}) {
  return (
    <div className={styles.priceTag}>
      <span>
        {price === null ? 'Liên hệ' : money(price)} / {unit}
      </span>
      <small>Giá tham khảo{updatedAt ? `, cập nhật ${date(updatedAt)}` : ''}</small>
    </div>
  );
}

function formatStampCode(code?: string) {
  if (!code) return 'Lứa hoa';
  if (code.startsWith('TT-DEMO-')) {
    return (
      <>
        TT-DEMO-
        <wbr />
        <span className={styles.stampTail}>{code.slice('TT-DEMO-'.length)}</span>
      </>
    );
  }
  return <span className={styles.stampTail}>{code}</span>;
}
export function LotStamp({
  code,
  startDate,
  artisan,
  size = 'sm',
  to,
  crossed = false,
  children,
}: {
  code?: string;
  startDate?: string;
  artisan?: string;
  size?: 'sm' | 'lg' | 'print';
  to?: string;
  crossed?: boolean;
  children?: ReactNode;
}) {
  const content = (
    <>
      {size !== 'sm' && <span className={styles.stampPlace}>Tây Tựu, Hà Nội</span>}
      {children ?? <strong>{formatStampCode(code)}</strong>}
      {startDate && (
        <span>{size === 'sm' ? date(startDate).replace(/\/\d{4}$/, '') : date(startDate)}</span>
      )}
      {size !== 'sm' && artisan && <span className={styles.stampArtisan}>{artisan}</span>}
    </>
  );
  const className = `${styles.stamp} ${styles[size]} ${crossed ? styles.crossed : ''}`;
  return to ? (
    <Link className={className} to={to}>
      {content}
    </Link>
  ) : (
    <span className={className}>{content}</span>
  );
}
