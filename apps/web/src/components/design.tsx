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
export type StatusState = 'open' | 'closed' | 'paused' | 'none' | 'growing';

/**
 * Biểu tượng trạng thái vẽ bằng SVG (không dùng ký tự): chấm đặc = mở/đang lớn, đồng hồ = đã đóng,
 * hai thanh dọc = tạm ngưng, vòng rỗng = không đón khách. Hình khác nhau nên không chỉ dựa vào màu.
 */
export function StatusGlyph({ state }: { state: StatusState }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      {state === 'open' || state === 'growing' ? (
        <circle cx="8" cy="8" r="4" fill="currentColor" stroke="none" />
      ) : state === 'closed' ? (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4.8V8l2.2 1.4" />
        </>
      ) : state === 'paused' ? (
        <>
          <circle cx="8" cy="8" r="6.2" />
          <path d="M6.3 5.6v4.8M9.7 5.6v4.8" />
        </>
      ) : (
        <circle cx="8" cy="8" r="4.6" />
      )}
    </svg>
  );
}

/** Phần tử SVG (chuỗi) của cùng biểu tượng trong ghim bản đồ, tọa độ theo khung 36 × 44 của ghim. */
export const markerGlyph: Record<StatusState, string> = {
  open: '<circle cx="18" cy="18" r="5" data-solid="true"/>',
  growing: '<circle cx="18" cy="18" r="5" data-solid="true"/>',
  closed:
    '<circle cx="18" cy="18" r="7.5"/><line x1="18" y1="13.5" x2="18" y2="18"/><line x1="18" y1="18" x2="21" y2="20"/>',
  paused:
    '<line x1="14.7" y1="12.5" x2="14.7" y2="23.5"/><line x1="21.3" y1="12.5" x2="21.3" y2="23.5"/>',
  none: '<circle cx="18" cy="18" r="5.5"/>',
};
export function StatusDot({ state, children }: { state: StatusState; children: ReactNode }) {
  return (
    <span className={`${styles.status} ${styles[state]}`}>
      <StatusGlyph state={state} />
      {children}
    </span>
  );
}
export function PriceTag({
  price,
  unit,
  updatedAt,
  subdued = false,
  caption = 'Giá tham khảo',
}: {
  price: number | null;
  unit: string;
  updatedAt?: string | null;
  /** Chú thích dưới giá: mặc định "Giá tham khảo" của sản phẩm; chào giá của nhà vườn dùng "Giá bạn đã chào". */
  caption?: string;
  subdued?: boolean;
}) {
  return (
    <div className={subdued ? styles.reference : styles.priceTag}>
      <span>
        {price === null ? 'Liên hệ' : money(price)} / {unit}
      </span>
      <small>
        {caption}
        {updatedAt ? `, cập nhật ${date(updatedAt)}` : ''}
      </small>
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
  size?: 'xs' | 'sm' | 'lg' | 'print';
  to?: string;
  crossed?: boolean;
  children?: ReactNode;
}) {
  const compact = size === 'xs' || size === 'sm';
  const content = (
    <>
      {!compact && <span className={styles.stampPlace}>Tây Tựu, Hà Nội</span>}
      {children ?? <strong>{formatStampCode(code)}</strong>}
      {startDate && (
        <span>{compact ? date(startDate).replace(/\/\d{4}$/, '') : date(startDate)}</span>
      )}
      {!compact && artisan && <span className={styles.stampArtisan}>{artisan}</span>}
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
