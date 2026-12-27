import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icons';
import { dateTime, safeReturn } from '../../lib/format';
import type { NotificationItem } from './api';
import {
  describeNotification,
  entryUnreadIds,
  formatNotificationTime,
  type NotificationRecordEntry,
} from './grouping';
import styles from './row.module.css';

/** Giữ mã cùng chữ “Đơn” khi tên vườn chiếm hết chiều ngang của chuông. */
function Subject({ text }: { text: string }) {
  const record = /^(.+) · ((?:Đơn|Yêu cầu) (?:BL|YC)-[A-Z0-9-]+)$/.exec(text);
  if (!record) return <span className={styles.subject}>{text}</span>;
  return (
    <span className={styles.subject}>
      {record[1]}
      <span className={styles.separator}> · </span>
      <span className={styles.record}>{record[2]}</span>
    </span>
  );
}

export function NotificationRow({
  entry,
  compact = false,
  onOpen,
  onMarkRead,
  isBusy = false,
  disableMarkRead = false,
}: {
  entry: NotificationRecordEntry<NotificationItem>;
  compact?: boolean;
  onOpen?: (item: NotificationItem, unreadIds: string[]) => void;
  onMarkRead?: (item: NotificationItem, unreadIds: string[]) => void;
  isBusy?: boolean;
  disableMarkRead?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const notice = entry.primary;
  const display = describeNotification(notice);
  const target = notice.link ? safeReturn(notice.link) : null;
  const unreadIds = entryUnreadIds(entry);
  const isUnread = entry.hasUnread;

  const handleOpen = () => {
    onOpen?.(notice, unreadIds);
  };

  return (
    <li
      className={`${styles.row} ${compact ? styles.rowCompact : ''} ${
        isUnread ? styles.rowUnread : ''
      }`.trim()}
    >
      <div className={styles.rowInner}>
        <div
          className={`${styles.icon} ${styles[`tone_${display.tone}`]}`.trim()}
          aria-hidden="true"
        >
          <Icon name={display.icon} />
        </div>

        <div className={styles.main}>
          {isUnread && <span className={styles.srOnly}>Thông báo chưa đọc: </span>}
          {target ? (
            <Link to={target} className={styles.rowLink} onClick={handleOpen}>
              <Subject text={display.subject} />
              {display.detail && <span className={styles.detail}>{display.detail}</span>}
            </Link>
          ) : (
            <div className={styles.rowStatic}>
              <Subject text={display.subject} />
              {display.detail && <span className={styles.detail}>{display.detail}</span>}
            </div>
          )}
          <div className={styles.metaLine}>
            <time
              className={styles.time}
              dateTime={notice.createdAt}
              title={dateTime(notice.createdAt)}
            >
              {formatNotificationTime(notice.createdAt)}
            </time>
            {entry.related.length > 0 &&
              (compact ? (
                <span className={styles.relatedCount}>
                  · +{entry.related.length} cập nhật cùng hồ sơ
                </span>
              ) : (
                <button
                  type="button"
                  className={styles.relatedToggle}
                  aria-expanded={expanded}
                  onClick={() => setExpanded((prev) => !prev)}
                >
                  <span>
                    {expanded ? 'Thu gọn cập nhật' : `+${entry.related.length} cập nhật cùng hồ sơ`}
                  </span>
                  <Icon name="chevron" />
                </button>
              ))}
          </div>
        </div>

        <div className={styles.aside}>
          {isUnread && <span className={styles.unreadDot} aria-hidden="true" />}
          {onMarkRead && isUnread && (
            <button
              type="button"
              className={styles.markButton}
              aria-label={`Đánh dấu đã đọc: ${notice.title}`}
              title="Đánh dấu đã đọc"
              aria-busy={isBusy || undefined}
              aria-disabled={isBusy || undefined}
              onClick={(event) => {
                if (isBusy || disableMarkRead) {
                  event.preventDefault();
                  return;
                }
                onMarkRead(notice, unreadIds);
              }}
            >
              {isBusy ? (
                <span className={styles.notifSpinner} data-spinner="" aria-hidden="true" />
              ) : (
                <Icon name="check" />
              )}
            </button>
          )}
        </div>
      </div>

      {!compact && expanded && entry.related.length > 0 && (
        <ul className={styles.relatedList} aria-label="Các cập nhật trước cùng hồ sơ">
          {entry.related.map((sub) => {
            const subDisplay = describeNotification(sub);
            const subTarget = sub.link ? safeReturn(sub.link) : target;
            return (
              <li key={sub.id} className={styles.relatedItem}>
                <span className={styles.relatedBullet} aria-hidden="true" />
                <div className={styles.relatedMain}>
                  {subTarget ? (
                    <Link
                      to={subTarget}
                      className={styles.relatedLink}
                      onClick={() => onOpen?.(sub, sub.read ? [] : [sub.id])}
                    >
                      {subDisplay.detail ?? sub.title}
                    </Link>
                  ) : (
                    <span>{subDisplay.detail ?? sub.title}</span>
                  )}
                  <time
                    className={styles.time}
                    dateTime={sub.createdAt}
                    title={dateTime(sub.createdAt)}
                  >
                    {formatNotificationTime(sub.createdAt)}
                  </time>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
