import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '../../components/icons';
import { Button, Notice } from '../../components/ui';
import { dateTime, safeReturn } from '../../lib/format';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { QueryContent, Workspace } from '../workspace/layout';
import style from '../workspace/workspace.module.css';
import { useMarkNotificationsRead, useNotificationFeed, type NotificationItem } from './api';
import { groupNotificationsByDay, reviewGroups } from './grouping';

type FilterTab = 'all' | 'unread' | 'review';

const TABS: { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'unread', label: 'Chưa đọc' },
  { key: 'review', label: 'Cần xem' },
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
  const feed = useNotificationFeed(user?.id, tab !== 'all');
  const write = useMarkNotificationsRead();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const pages = useMemo(() => feed.data?.pages ?? [], [feed.data?.pages]);
  const items = useMemo(() => pages.flatMap((page) => page.items), [pages]);
  const unread = pages[0]?.unread ?? 0;
  const groups = useMemo(
    () => (tab === 'review' ? reviewGroups(items) : groupNotificationsByDay(items)),
    [items, tab],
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
            tone="quiet"
            busy={isMarkingAll}
            onClick={() => {
              if (!write.isPending) write.mutate(null);
            }}
          >
            Đánh dấu tất cả
          </Button>
        ) : undefined
      }
    >
      <div className={style.panel}>
        {write.isError && <Notice tone="error">{write.error.message}</Notice>}
        <div className={style.notifToolbar}>
          <div className={style.tabs} role="tablist" aria-label="Lọc thông báo">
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
                  className={style.tabButton}
                  onClick={() => setTab(item.key)}
                  onKeyDown={(event) => handleTabKeyDown(index, event)}
                >
                  {item.label}
                  {item.key === 'unread' && unread > 0 ? ` (${unread})` : ''}
                </button>
              );
            })}
          </div>
          <span className={style.meta}>{unread} chưa đọc</span>
        </div>

        <QueryContent
          query={feed}
          empty={() => !groups.length && !feed.hasNextPage}
          emptyTitle={
            tab === 'review'
              ? 'Không còn thông báo cần xem trong số tin chưa đọc'
              : tab === 'unread'
                ? 'Không có thông báo chưa đọc'
                : 'Chưa có thông báo'
          }
          next={
            tab !== 'all' ? (
              <Button type="button" tone="quiet" onClick={() => setTab('all')}>
                Xem tất cả thông báo
              </Button>
            ) : (
              'Thông báo về hồ sơ, báo giá và đơn hàng sẽ xuất hiện tại đây.'
            )
          }
        >
          {() => (
            <div className={style.notifGroups}>
              {tab === 'review' && (
                <p className={style.meta}>
                  {groups.length
                    ? 'Tin chưa đọc về yêu cầu, chào giá, phân bổ, thanh toán và khiếu nại. Mở hồ sơ để kiểm tra trạng thái mới nhất.'
                    : 'Chưa có mục phù hợp trong số tin đã tải. Bấm Xem thêm để kiểm tra các tin cũ hơn.'}
                </p>
              )}
              {groups.map((group) => (
                <section key={group.key} className={style.notifGroup}>
                  <h2 className={style.notifDayHeading}>{group.label}</h2>
                  <ul className={style.notifList}>
                    {group.items.map((notice) => {
                      const target = notice.link ? safeReturn(notice.link) : null;
                      return (
                        <li
                          key={notice.id}
                          className={`${style.notifRow} ${notice.read ? '' : style.notifUnread}`.trim()}
                        >
                          <div className={style.notifIcon}>
                            <Icon
                              name={notificationIcons[notice.type?.split('.')[0] ?? ''] ?? 'bell'}
                            />
                            {!notice.read && <span className={style.notifDot} />}
                          </div>
                          {!notice.read && (
                            <span className={style.srOnly}>Thông báo chưa đọc: </span>
                          )}
                          <div className={style.notifMain}>
                            <div className={style.notifTitleRow}>
                              {target ? (
                                <Link
                                  to={target}
                                  className={style.notifTitleLink}
                                  onClick={() => openItem(notice)}
                                >
                                  {notice.title}
                                </Link>
                              ) : (
                                <span className={style.notifTitleText}>{notice.title}</span>
                              )}
                            </div>
                            <p className={style.meta}>{dateTime(notice.createdAt)}</p>
                            {notice.body && <p className={style.notifBody}>{notice.body}</p>}
                          </div>
                          {!notice.read &&
                            (() => {
                              const isRowBusy = write.isPending && write.variables === notice.id;
                              return (
                                <div className={style.notifActions}>
                                  <button
                                    type="button"
                                    className={style.notifMarkButton}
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
                                      <span className={style.notifSpinner} aria-hidden="true" />
                                    ) : (
                                      <Icon name="check" />
                                    )}
                                  </button>
                                </div>
                              );
                            })()}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              {feed.hasNextPage && (
                <div className={style.actions}>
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
