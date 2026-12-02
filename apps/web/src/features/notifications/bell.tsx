import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icons';
import { Button, ErrorState, Loading, Notice } from '../../components/ui';
import { dateTime, safeReturn } from '../../lib/format';
import { useLatestNotifications, useMarkNotificationsRead, useNotifications } from './api';
import styles from './bell.module.css';

const PANEL_ID = 'notification-panel';
const SHOWN = 5;

/** Chuông trên header: số chưa đọc, 5 thông báo mới nhất trong popover và đường tới trang đầy đủ. */
export function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const unread = useNotifications(userId).data?.unread ?? 0;
  // Danh sách chỉ tải khi mở chuông, tránh thêm một yêu cầu ở mọi trang.
  const feed = useLatestNotifications(userId, SHOWN, open);
  const read = useMarkNotificationsRead();
  const items = feed.data?.items ?? [];
  const close = () => panel.current?.hidePopover();

  return (
    <>
      <button
        type="button"
        className={styles.bell}
        popoverTarget={PANEL_ID}
        aria-expanded={open}
        aria-label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
      >
        <Icon name="bell" />
        {unread > 0 && (
          <small className={styles.badge} aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </small>
        )}
      </button>
      <div
        ref={panel}
        id={PANEL_ID}
        popover="auto"
        className={styles.panel}
        role="dialog"
        aria-label="Thông báo mới"
        onToggle={(event) => setOpen(event.newState === 'open')}
      >
        <div className={styles.head}>
          <strong>Thông báo</strong>
          {unread > 0 && (
            <Button
              type="button"
              tone="quiet"
              className={styles.markAll}
              busy={read.isPending && read.variables === null}
              onClick={() => read.mutate(null)}
            >
              Đánh dấu đã đọc
            </Button>
          )}
        </div>
        {read.isError && <Notice tone="error">{read.error.message}</Notice>}
        {/* Chỉ dựng danh sách khi đang mở: bảng đóng không để lại bản sao ẩn của thông báo trên trang. */}
        {!open ? null : feed.isPending ? (
          <Loading label="Đang tải thông báo…" />
        ) : feed.isError ? (
          <ErrorState error={feed.error} retry={() => void feed.refetch()} />
        ) : !items.length ? (
          <p className={styles.none}>Chưa có thông báo nào.</p>
        ) : (
          <ul className={styles.list}>
            {items.map((item) => (
              <li key={item.id} className={item.read ? undefined : styles.unread}>
                <Link
                  to={item.link ? safeReturn(item.link) : '/thong-bao'}
                  onClick={() => {
                    if (!item.read) read.mutate(item.id);
                    close();
                  }}
                >
                  <span className={styles.title}>
                    {!item.read && <span className={styles.srOnly}>Chưa đọc: </span>}
                    {item.title}
                  </span>
                  <time dateTime={item.createdAt}>{dateTime(item.createdAt)}</time>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link to="/thong-bao" className={styles.all} onClick={close}>
          Xem tất cả thông báo
        </Link>
      </div>
    </>
  );
}
