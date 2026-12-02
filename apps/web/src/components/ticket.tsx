import type { ReactNode } from 'react';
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
          <ul className={styles.facts}>
            {farmName && <li>Vườn: {farmName}</li>}
            {dateLabel && <li>Ngày: {dateLabel}</li>}
            {timeLabel && <li>Giờ: {timeLabel}</li>}
            {guestsLabel && <li>Số khách: {guestsLabel}</li>}
          </ul>
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
      </div>
      {qr && <div className={styles.stub}>{qr}</div>}
    </article>
  );
}
