import type { ReactNode } from 'react';
import { FactList } from './fact-list';
import styles from './ticket.module.css';

/**
 * Thẻ vé tham quan làng hoa dạng giấy dó có đường xé răng cưa và cuống mã QR.
 */
export function Ticket({
  code,
  title,
  farmName,
  dateLabel,
  timeLabel,
  guestsLabel,
  guestsHeading = 'Số khách',
  total,
  totalHint,
  status,
  media,
  qr,
  actions,
  className = '',
}: {
  code: string;
  title: string;
  farmName?: string;
  dateLabel?: string;
  timeLabel?: string;
  guestsLabel?: string;
  /** Nhãn của dữ kiện thứ tư: “Số khách” với vé đã đặt, “Chỗ trống” với khung giờ còn mở. */
  guestsHeading?: string;
  /** Tổng tiền của vé, tách khỏi số khách để dễ thấy; `totalHint` là dòng phụ như số tiền đã giảm. */
  total?: ReactNode;
  totalHint?: ReactNode;
  status?: ReactNode;
  media?: ReactNode;
  qr?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <article className={`${styles.ticket} ${className}`.trim()}>
      <div className={styles.main}>
        {media && <div className={styles.media}>{media}</div>}
        <div className={styles.body}>
          <div className={styles.top}>
            <span className={styles.code}>{code}</span>
            {status}
          </div>
          <h3 className={styles.title}>{title}</h3>
          <FactList
            className={styles.facts}
            min="8.5rem"
            items={[
              { label: 'Vườn', value: farmName },
              { label: 'Ngày', value: dateLabel },
              { label: 'Giờ', value: timeLabel },
              { label: guestsHeading, value: guestsLabel },
            ]}
          />
          {total && (
            <p className={styles.total}>
              <span>Tổng tiền</span>
              <strong>{total}</strong>
              {totalHint && <small>{totalHint}</small>}
            </p>
          )}
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
      </div>
      {qr && <div className={styles.stub}>{qr}</div>}
    </article>
  );
}
