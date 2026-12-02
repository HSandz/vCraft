import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { remaining } from '../../lib/deadline';
import { dateTime } from '../../lib/format';
import styles from './page-status.module.css';

/** Cập nhật mỗi phút để đồng hồ hạn không đứng yên khi người dùng để trang mở. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

export interface Fact {
  label: string;
  value: ReactNode;
}

/**
 * Dải trạng thái ngay dưới tiêu đề trang chi tiết: trạng thái, hạn đang chạy, vài dữ kiện chính và
 * một thao tác chính cho bước tiếp theo. Thao tác hiếm hoặc nguy hiểm nằm trong `menu` (ActionMenu).
 */
export function PageStatusHeader({
  status,
  deadline,
  facts = [],
  action,
  menu,
  children,
}: {
  status: ReactNode;
  /** `done` = hạn không còn áp dụng (đã xong, đã đóng): chỉ hiện mốc, không đếm ngược. */
  deadline?: { label: string; at: string; done?: boolean };
  facts?: Fact[];
  action?: ReactNode;
  menu?: ReactNode;
  /** Một câu giải thích bước tiếp theo, đặt dưới hàng trạng thái. */
  children?: ReactNode;
}) {
  const now = useNow(Boolean(deadline && !deadline.done));
  const left = deadline && !deadline.done ? remaining(deadline.at, now) : null;
  return (
    <section className={styles.header} aria-label="Trạng thái và bước tiếp theo">
      <div className={styles.row}>
        <div className={styles.summary}>
          <div className={styles.status}>
            {status}
            {deadline && (
              <span className={`${styles.deadline} ${left?.urgent ? styles.urgent : ''}`.trim()}>
                <Icon name="clock" />
                <span>
                  {deadline.label} <time dateTime={deadline.at}>{dateTime(deadline.at)}</time>
                  {left && <strong>, {left.text}</strong>}
                </span>
              </span>
            )}
          </div>
          {facts.length > 0 && (
            <dl className={styles.facts}>
              {facts.map((fact) => (
                <div key={fact.label}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {(action || menu) && (
          <div className={styles.actions}>
            {action}
            {menu}
          </div>
        )}
      </div>
      {children && <div className={styles.next}>{children}</div>}
    </section>
  );
}
