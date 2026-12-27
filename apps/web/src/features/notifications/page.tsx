import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../components/icons';
import { TabIndicator } from '../../components/tabs';
import { Button, Loading, Notice } from '../../components/ui';
import { notify } from '../../lib/notify';
import { useTabStrip } from '../../lib/use-active-in-view';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { QueryContent, Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import {
  useMarkNotificationsRead,
  useNotificationFeed,
  useNotifications,
  type NotificationItem,
} from './api';
import {
  NOTIFICATION_CATEGORY_LABELS,
  groupNotificationsByDayAndRecord,
  isReviewNotification,
  markReadTarget,
  notificationCategory,
  reviewScopeDescription,
  type NotificationCategory,
  type NotificationRecordEntry,
} from './grouping';
import { NotificationRow } from './row';
import styles from './page.module.css';

type FilterTab = 'all' | 'unread' | 'review';
type TypeFilter = 'all' | NotificationCategory;

const MAX_AUTO_SCAN_PAGES = 8;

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
  const [menuOpen, setMenuOpen] = useState(false);

  const summary = useNotifications(user?.id);
  const serverFilter = Boolean(summary.data?.capabilities?.serverFilter);

  const feed = useNotificationFeed(user?.id, {
    unreadOnly: tab !== 'all',
    reviewOnly: tab === 'review',
    category: typeFilter === 'all' ? undefined : typeFilter,
    serverFilter,
  });
  const write = useMarkNotificationsRead();

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const filterBtnRef = useRef<HTMLButtonElement>(null);
  const filterMenuRef = useRef<HTMLDivElement>(null);
  const { stripRef, indicatorRef } = useTabStrip<HTMLDivElement>(tab);

  const pages = useMemo(() => feed.data?.pages ?? [], [feed.data?.pages]);
  const items = useMemo(() => pages.flatMap((page) => page.items), [pages]);
  const unread = pages[0]?.unread ?? summary.data?.unread ?? 0;
  const totalLoadedScope = pages[0]?.total ?? items.length;

  // Khi API hỗ trợ lọc máy chủ, danh sách đã lọc sẵn; khi dùng chế độ tương thích cũ, lọc trên phần đã tải và tự quét trang tiếp.
  const filteredItems = useMemo(() => {
    let list = items;
    if (!serverFilter && tab === 'review') {
      list = list.filter((item) => isReviewNotification(item, user?.role));
    }
    if (!serverFilter && typeFilter !== 'all') {
      list = list.filter((item) => notificationCategory(item.type) === typeFilter);
    }
    return list;
  }, [items, serverFilter, tab, typeFilter, user?.role]);

  // Nếu đang lọc phía client mà trang hiện tại chưa có kết quả khớp nhưng vẫn còn trang sau, tự động tải tiếp (tối đa MAX_AUTO_SCAN_PAGES) để không bao giờ hiện khoảng trắng vô nghĩa.
  const needsClientScan =
    !serverFilter &&
    (typeFilter !== 'all' || tab === 'review') &&
    filteredItems.length === 0 &&
    Boolean(feed.hasNextPage) &&
    pages.length < MAX_AUTO_SCAN_PAGES;

  const fetchNextPage = feed.fetchNextPage;
  const isFetchingNextPage = feed.isFetchingNextPage;
  const isFeedError = feed.isError;
  useEffect(() => {
    if (needsClientScan && !isFetchingNextPage && !isFeedError) {
      void fetchNextPage();
    }
  }, [needsClientScan, isFetchingNextPage, isFeedError, fetchNextPage]);

  // Đóng menu lọc loại khi bấm ra ngoài hoặc nhấn Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const first = filterMenuRef.current?.querySelector<HTMLButtonElement>('button');
    first?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-type-filter-wrap]')) return;
      setMenuOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
        filterBtnRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  // Nhóm ngày một lần (không lặp tiêu đề Hôm nay/Hôm qua) và gom cập nhật cùng hồ sơ.
  const sections = useMemo(() => groupNotificationsByDayAndRecord(filteredItems), [filteredItems]);

  const handleTabKeyDown = (index: number, event: KeyboardEvent<HTMLButtonElement>) => {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    setTab(TABS[next]!.key);
    const el = tabRefs.current[next];
    el?.focus();
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const handleFilterMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      filterMenuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    );
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      buttons[(current + 1) % buttons.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      buttons[(current - 1 + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      buttons.at(-1)?.focus();
    } else if (event.key === 'Tab') {
      setMenuOpen(false);
    }
  };

  const handleOpen = (_notice: NotificationItem, unreadIds: string[]) => {
    const payload = markReadTarget(unreadIds);
    if (payload) write.mutate(payload);
  };

  const handleMarkRead = (_notice: NotificationItem, unreadIds: string[]) => {
    const payload = markReadTarget(unreadIds);
    if (payload) write.mutate(payload);
  };

  const isRowBusy = (entry: NotificationRecordEntry<NotificationItem>) => {
    if (!write.isPending || write.variables === null) return false;
    const entryIds = [entry.primary.id, ...entry.related.map((item) => item.id)];
    if (typeof write.variables === 'string') return entryIds.includes(write.variables);
    return write.variables.some((id) => entryIds.includes(id));
  };

  const isMarkingAll = write.isPending && write.variables === null;
  const activeTypeLabel = typeFilter === 'all' ? 'Loại' : NOTIFICATION_CATEGORY_LABELS[typeFilter];
  const isScanning = needsClientScan || (filteredItems.length === 0 && feed.isFetchingNextPage);
  const partialScanEmpty =
    !serverFilter &&
    !isScanning &&
    sections.length === 0 &&
    Boolean(feed.hasNextPage) &&
    (typeFilter !== 'all' || tab === 'review');

  const clearFilters = () => {
    setTypeFilter('all');
    setTab('all');
  };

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
          <span className={styles.srOnly}>{unread} chưa đọc</span>
          <div ref={stripRef} className={styles.tablist} role="tablist" aria-label="Lọc thông báo">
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
                  <span>{item.label}</span>
                  {item.key === 'unread' && unread > 0 && (
                    <span className={styles.tabCount}>({unread})</span>
                  )}
                </button>
              );
            })}
            <TabIndicator ref={indicatorRef} />
          </div>

          <div className={styles.toolbarMeta}>
            <span className={styles.mobileCount}>
              {totalLoadedScope > 0 ? `${totalLoadedScope} thông báo` : '0 thông báo'}
            </span>
            <div className={styles.filterWrap} data-type-filter-wrap>
              <button
                ref={filterBtnRef}
                type="button"
                className={`${styles.filterTrigger} ${
                  typeFilter !== 'all' ? styles.filterTriggerActive : ''
                }`.trim()}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={
                  typeFilter === 'all'
                    ? 'Lọc theo loại thông báo'
                    : `Đang lọc loại: ${activeTypeLabel}`
                }
                onClick={() => setMenuOpen((prev) => !prev)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' && !menuOpen) {
                    event.preventDefault();
                    setMenuOpen(true);
                  }
                }}
              >
                <Icon name="filter" />
                <span>{activeTypeLabel}</span>
                {typeFilter !== 'all' && <span className={styles.filterBadge}>1</span>}
              </button>

              {menuOpen && (
                <div
                  ref={filterMenuRef}
                  role="menu"
                  aria-label="Chọn loại thông báo"
                  className={styles.filterMenu}
                  onKeyDown={handleFilterMenuKeyDown}
                >
                  {TYPE_FILTERS.map((option) => {
                    const active = typeFilter === option.key;
                    return (
                      <button
                        key={option.key}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        className={`${styles.filterOption} ${
                          active ? styles.filterOptionActive : ''
                        }`.trim()}
                        onClick={() => {
                          setTypeFilter(option.key);
                          setMenuOpen(false);
                          filterBtnRef.current?.focus();
                        }}
                      >
                        <span className={styles.filterCheck} aria-hidden="true">
                          {active && <Icon name="check" />}
                        </span>
                        <span>{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {(typeFilter !== 'all' || tab === 'review') && (
          <div className={styles.scopeBar}>
            {tab === 'review' && (
              <p className={styles.scopeText}>{reviewScopeDescription(user?.role)}</p>
            )}
            {typeFilter !== 'all' && (
              <div className={styles.activeChipRow}>
                <span className={styles.activeFilterTag}>
                  Loại: {NOTIFICATION_CATEGORY_LABELS[typeFilter]}
                  <button
                    type="button"
                    className={styles.activeFilterClear}
                    aria-label="Xóa lọc loại"
                    onClick={() => setTypeFilter('all')}
                  >
                    <Icon name="close" />
                  </button>
                </span>
              </div>
            )}
          </div>
        )}

        <QueryContent
          query={feed}
          empty={() => !isScanning && !sections.length && !feed.hasNextPage}
          emptyTitle={
            typeFilter !== 'all'
              ? `Không có thông báo thuộc mục ${NOTIFICATION_CATEGORY_LABELS[typeFilter]}`
              : tab === 'review'
                ? 'Không còn thông báo cần xem'
                : tab === 'unread'
                  ? 'Không có thông báo chưa đọc'
                  : 'Chưa có thông báo'
          }
          next={
            typeFilter !== 'all' || tab !== 'all' ? (
              <Button type="button" tone="secondary" onClick={clearFilters}>
                Xóa bộ lọc
              </Button>
            ) : (
              'Thông báo về hồ sơ, báo giá và đơn hàng sẽ xuất hiện tại đây.'
            )
          }
        >
          {() => (
            <div className={styles.groups}>
              {isScanning ? (
                <div className={styles.scanState}>
                  <Loading
                    label={`Đang tìm thông báo phù hợp (đã kiểm tra ${items.length}/${totalLoadedScope})…`}
                  />
                </div>
              ) : partialScanEmpty ? (
                <div className={styles.scanEmpty} role="status">
                  <p>
                    Chưa tìm thấy thông báo khớp trong {items.length} / {totalLoadedScope} thông báo
                    gần nhất.
                  </p>
                  <div className={styles.scanActions}>
                    <Button
                      type="button"
                      tone="secondary"
                      busy={feed.isFetchingNextPage}
                      onClick={() => void feed.fetchNextPage()}
                    >
                      Tìm tiếp trong tin cũ hơn
                    </Button>
                    <Button type="button" tone="quiet" onClick={clearFilters}>
                      Xóa bộ lọc
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {sections.map((section) => (
                    <section key={section.key} className={styles.group}>
                      <h2 className={styles.dayHeading}>{section.label}</h2>
                      <ul className={styles.list}>
                        {section.entries.map((entry) => (
                          <NotificationRow
                            key={entry.key}
                            entry={entry}
                            onOpen={handleOpen}
                            onMarkRead={handleMarkRead}
                            isBusy={isRowBusy(entry)}
                            disableMarkRead={write.isPending}
                          />
                        ))}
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
                </>
              )}
            </div>
          )}
        </QueryContent>
      </div>
    </Workspace>
  );
}
