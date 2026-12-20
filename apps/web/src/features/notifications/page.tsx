import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '../../components/icons';
import { Button, Notice } from '../../components/ui';
import { dateTime, safeReturn } from '../../lib/format';
import { notify } from '../../lib/notify';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { QueryContent, Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import { useMarkNotificationsRead, useNotificationFeed, type NotificationItem } from './api';
import {
  NOTIFICATION_CATEGORY_LABELS,
  formatRelativeTime,
  groupNotificationsByDay,
  notificationCategory,
  reviewGroups,
  type NotificationCategory,
} from './grouping';
import styles from './page.module.css';

type FilterTab = 'all' | 'unread' | 'review';
type TypeFilter = 'all' | NotificationCategory;

const TABS: { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'unread', label: 'Chưa đọc' },
  { key: 'review', label: 'Cần xem' },
];

const TYPE_FILTERS: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: 'Tất cả loại' },
  { key: 'orders', label: NOTIFICATION_CATEGORY_LABELS.orders },
  { key: 'quotes', label: NOTIFICATION_CATEGORY_LABELS.quotes },
  { key: 'payments', label: NOTIFICATION_CATEGORY_LABELS.payments },
  { key: 'messages', label: NOTIFICATION_CATEGORY_LABELS.messages },
  { key: 'disputes', label: NOTIFICATION_CATEGORY_LABELS.disputes },
  { key: 'other', label: NOTIFICATION_CATEGORY_LABELS.other },
];

const notificationIcons: Readonly<Record<string, IconName>> = {
  request: 'fileText',
  bid: 'fileText',
  plan: 'split',
  order: 'package',
  allocation: 'clipboardCheck',
  reallocation: 'split',
  retail_order: 'shoppingBag',
  tour: 'ticket',
  payment: 'banknote',
  payout: 'wallet',
  shipment: 'truck',
  dispute: 'flag',
  retail_dispute: 'flag',
  complaint: 'flag',
  message: 'message',
};

export function NotificationsPage() {
  return (
    <Protected>
      <Inbox />
    </Protected>
  );
}

function Inbox() {
  const user = useSession().data?.user;
  const [tab, setTab] = useState<FilterTab>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const feed = useNotificationFeed(user?.id, tab !== 'all');
  const write = useMarkNotificationsRead();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const pages = useMemo(() => feed.data?.pages ?? [], [feed.data?.pages]);
  const items = useMemo(() => pages.flatMap((page) => page.items), [pages]);
  const unread = pages[0]?.unread ?? 0;

  const filteredItems = useMemo(
    () =>
      typeFilter === 'all'
        ? items
        : items.filter((item) => notificationCategory(item.type) === typeFilter),
    [items, typeFilter],
  );

  const groups = useMemo(
    () => (tab === 'review' ? reviewGroups(filteredItems) : groupNotificationsByDay(filteredItems)),
    [filteredItems, tab],
  );

  const handleTabKeyDown = (index: number, event: KeyboardEvent<HTMLButtonElement>) => {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    setTab(TABS[next]!.key);
    tabRefs.current[next]?.focus();
  };

  const openItem = (notice: NotificationItem) => {
    if (!notice.read) write.mutate(notice.id);
  };
  const isMarkingAll = write.isPending && write.variables === null;

  return (
    <Workspace
      title="Thông báo"
      actions={
        unread > 0 ? (
          <Button
            type="button"
            tone="secondary"
            busy={isMarkingAll}
            onClick={() => {
              if (!write.isPending) {
                write.mutate(null, {
                  onSuccess: () => notify.success('Đã đánh dấu tất cả thông báo là đã đọc.'),
                });
              }
            }}
          >
            Đánh dấu tất cả đã đọc
          </Button>
        ) : undefined
      }
    >
      <div className={workspace.panel}>
        {write.isError && <Notice tone="error">{write.error.message}</Notice>}
        <div className={styles.toolbar}>
          <div className={styles.tablist} role="tablist" aria-label="Lọc thông báo">
            {TABS.map((item, index) => {
              const selected = tab === item.key;
              return (
                <button
                  key={item.key}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  className={styles.tabButton}
                  onClick={() => setTab(item.key)}
                  onKeyDown={(event) => handleTabKeyDown(index, event)}
                >
                  {item.label}
                  {item.key === 'unread' && unread > 0 ? ` (${unread})` : ''}
                </button>
              );
            })}
          </div>
          <span className={styles.unreadCount}>{unread} chưa đọc</span>
        </div>

        <div className={styles.typeChips} role="group" aria-label="Lọc theo loại thông báo">
          {TYPE_FILTERS.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className={styles.typeChip}
              aria-pressed={typeFilter === chip.key}
              onClick={() => setTypeFilter(chip.key)}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <QueryContent
          query={feed}
          empty={() => !groups.length && !feed.hasNextPage}
          emptyTitle={
            typeFilter !== 'all'
              ? 'Không có thông báo thuộc loại này'
              : tab === 'review'
                ? 'Không còn thông báo cần xem trong số tin chưa đọc'
                : tab === 'unread'
                  ? 'Không có thông báo chưa đọc'
                  : 'Chưa có thông báo'
          }
          next={
            typeFilter !== 'all' ? (
              <Button type="button" tone="quiet" onClick={() => setTypeFilter('all')}>
                Xem tất cả loại
              </Button>
            ) : tab !== 'all' ? (
              <Button type="button" tone="quiet" onClick={() => setTab('all')}>
                Xem tất cả thông báo
              </Button>
            ) : (
              'Thông báo về hồ sơ, báo giá và đơn hàng sẽ xuất hiện tại đây.'
            )
          }
        >
          {() => (
            <div className={styles.groups}>
              {tab === 'review' && (
                <p className={workspace.meta}>
                  {groups.length
                    ? 'Tin chưa đọc về yêu cầu, chào giá, phân bổ, thanh toán và khiếu nại. Mở hồ sơ để kiểm tra trạng thái mới nhất.'
                    : 'Chưa có mục phù hợp trong số tin đã tải. Bấm Xem thêm để kiểm tra các tin cũ hơn.'}
                </p>
              )}
              {groups.map((group) => (
                <section key={group.key} className={styles.group}>
                  <h2 className={styles.dayHeading}>{group.label}</h2>
                  <ul className={styles.list}>
                    {group.items.map((notice) => {
                      const target = notice.link ? safeReturn(notice.link) : null;
                      const category = notificationCategory(notice.type);
                      const isRowBusy = write.isPending && write.variables === notice.id;
                      return (
                        <li
                          key={notice.id}
                          className={`${styles.row} ${notice.read ? '' : styles.rowUnread}`.trim()}
                        >
                          <div
                            className={`${styles.icon} ${styles[`tone_${category}`]}`.trim()}
                            aria-hidden="true"
                          >
                            <Icon
                              name={notificationIcons[notice.type?.split('.')[0] ?? ''] ?? 'bell'}
                            />
                          </div>
                          <div className={styles.main}>
                            {!notice.read && (
                              <span className={styles.srOnly}>Thông báo chưa đọc: </span>
                            )}
                            {target ? (
                              <Link
                                to={target}
                                className={styles.titleLink}
                                onClick={() => openItem(notice)}
                              >
                                {notice.title}
                              </Link>
                            ) : (
                              <span className={styles.titleText}>{notice.title}</span>
                            )}
                            {notice.body && <p className={styles.body}>{notice.body}</p>}
                          </div>
                          <div className={styles.aside}>
                            <time
                              className={styles.time}
                              dateTime={notice.createdAt}
                              title={dateTime(notice.createdAt)}
                            >
                              {formatRelativeTime(notice.createdAt)}
                            </time>
                            {!notice.read && (
                              <>
                                <span className={styles.unreadDot} aria-hidden="true" />
                                <button
                                  type="button"
                                  className={styles.markButton}
                                  aria-label={`Đánh dấu đã đọc: ${notice.title}`}
                                  title="Đánh dấu đã đọc"
                                  aria-busy={isRowBusy || undefined}
                                  aria-disabled={isRowBusy || undefined}
                                  onClick={(event) => {
                                    if (isRowBusy || write.isPending) {
                                      event.preventDefault();
                                      return;
                                    }
                                    write.mutate(notice.id);
                                  }}
                                >
                                  {isRowBusy ? (
                                    <span className={styles.notifSpinner} aria-hidden="true" />
                                  ) : (
                                    <Icon name="check" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              {feed.hasNextPage && (
                <div className={styles.moreWrap}>
                  <Button
                    type="button"
                    tone="secondary"
                    busy={feed.isFetchingNextPage}
                    onClick={() => void feed.fetchNextPage()}
                  >
                    {feed.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </QueryContent>
      </div>
    </Workspace>
  );
}
