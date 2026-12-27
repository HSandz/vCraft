import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icons';
import { afterPanelExit } from '../../components/panel-presence';
import { Button, ErrorState, Loading, Notice } from '../../components/ui';
import { useSession } from '../auth/api';
import { useLatestNotifications, useMarkNotificationsRead, useNotifications } from './api';
import { collapseByRecord, isReviewNotification, markReadTarget } from './grouping';
import { NotificationRow } from './row';
import styles from './bell.module.css';

const PANEL_ID = 'notification-panel';
const SHOWN = 12;

type BellTab = 'all' | 'unread' | 'review';

const BELL_TABS: { key: BellTab; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'unread', label: 'Chưa đọc' },
  { key: 'review', label: 'Cần xem' },
];

/** Chuông trên header: bảng neo trên máy tính và ngăn trượt từ đáy trên màn hẹp, luôn giữ cố định tiêu đề và chân bảng. */
export function NotificationBell({ userId }: { userId: string }) {
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed');
  const [tab, setTab] = useState<BellTab>('all');
  const [scrollEdges, setScrollEdges] = useState({ top: false, bottom: false });
  const open = phase === 'open';
  const panel = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const role = useSession().data?.user?.role;

  const updateScrollEdges = useCallback(() => {
    const el = bodyRef.current;
    if (!el) return;
    const top = el.scrollTop > 4;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight > 4;
    setScrollEdges((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  }, []);

  useLayoutEffect(() => {
    if (phase === 'closing' && panel.current) {
      return afterPanelExit(panel.current, () => setPhase('closed'));
    }
  }, [phase]);

  const summary = useNotifications(userId);
  const unread = summary.data?.unread ?? 0;
  const serverFilter = Boolean(summary.data?.capabilities?.serverFilter);
  // Danh sách chỉ tải khi mở chuông, tránh thêm một yêu cầu ở mọi trang; đổi sang Chưa đọc/Cần xem sẽ lọc trực tiếp theo bộ lọc thật.
  const feed = useLatestNotifications(userId, SHOWN, open, {
    unreadOnly: tab === 'unread' || tab === 'review',
    reviewOnly: tab === 'review',
    serverFilter,
  });
  const read = useMarkNotificationsRead();
  const items = useMemo(() => feed.data?.items ?? [], [feed.data?.items]);
  const close = () => panel.current?.hidePopover();

  useLayoutEffect(() => {
    if (!open) return;
    const el = bodyRef.current;
    if (!el) return;
    updateScrollEdges();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateScrollEdges);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, tab, items, feed.isPending, updateScrollEdges]);

  const { actionEntries, updateEntries, filteredEntries } = useMemo(() => {
    const collapsed = collapseByRecord(items);
    const review = collapsed.filter((entry) => isReviewNotification(entry.primary, role));
    const reviewKeys = new Set(review.map((entry) => entry.key));
    const updates = collapsed.filter((entry) => !reviewKeys.has(entry.key));
    const unreadEntries = collapsed.filter((entry) => entry.hasUnread);
    // Khi có cả hai nhóm trong tab "Tất cả", giữ cân đối 2 việc cần phản hồi + 3 cập nhật để cả hai đều thấy ngay.
    const maxActions = updates.length > 0 ? 2 : 5;

    return {
      actionEntries: review.slice(0, maxActions),
      updateEntries: updates.slice(0, 3),
      filteredEntries:
        tab === 'unread'
          ? unreadEntries.slice(0, 6)
          : tab === 'review'
            ? (serverFilter ? collapsed : review).slice(0, 6)
            : collapsed.slice(0, 6),
    };
  }, [items, role, serverFilter, tab]);

  const handleTabKeyDown = (index: number, event: KeyboardEvent<HTMLButtonElement>) => {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % BELL_TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + BELL_TABS.length) % BELL_TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = BELL_TABS.length - 1;
    else return;
    event.preventDefault();
    setTab(BELL_TABS[next]!.key);
    tabRefs.current[next]?.focus();
  };

  const handleOpenItem = (_item: unknown, unreadIds: string[]) => {
    const payload = markReadTarget(unreadIds);
    if (payload) read.mutate(payload);
    close();
  };

  const showSplitSections = tab === 'all' && actionEntries.length > 0;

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
        data-panel-present={phase !== 'closed' || undefined}
        inert={phase === 'closing'}
        onToggle={(event) => setPhase(event.newState === 'open' ? 'open' : 'closing')}
      >
        <div className={styles.headWrap}>
          <div className={styles.sheetHandle} aria-hidden="true" />
          <div className={styles.head}>
            <strong className={styles.heading}>Thông báo</strong>
            <div className={styles.headActions}>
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
              <button
                type="button"
                className={styles.closeBtn}
                aria-label="Đóng thông báo"
                onClick={close}
              >
                <Icon name="close" />
              </button>
            </div>
          </div>

          <div className={styles.miniTabs} role="tablist" aria-label="Lọc nhanh thông báo">
            {BELL_TABS.map((item, index) => {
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
                  className={styles.miniTab}
                  onClick={() => setTab(item.key)}
                  onKeyDown={(event) => handleTabKeyDown(index, event)}
                >
                  {item.label}
                  {item.key === 'unread' && unread > 0 ? ` · ${unread > 99 ? '99+' : unread}` : ''}
                </button>
              );
            })}
          </div>
          {read.isError && <Notice tone="error">{read.error.message}</Notice>}
        </div>

        <div
          className={styles.bodyWrap}
          data-scroll-top={scrollEdges.top || undefined}
          data-scroll-bottom={scrollEdges.bottom || undefined}
        >
          <div
            ref={bodyRef}
            className={styles.body}
            role="region"
            aria-label="Danh sách thông báo"
            tabIndex={0}
            onScroll={updateScrollEdges}
          >
            {/* Giữ chiều cao trong lúc khép, sau đó gỡ danh sách để tránh trùng nội dung trên trang. */}
            {phase === 'closed' ? null : feed.isPending ? (
              <Loading label="Đang tải thông báo…" />
            ) : feed.isError ? (
              <ErrorState error={feed.error} retry={() => void feed.refetch()} />
            ) : !items.length ? (
              <p className={styles.none}>Chưa có thông báo nào.</p>
            ) : showSplitSections ? (
              <>
                <div className={styles.section}>
                  <p className={styles.sectionCaption}>Cần xem trước</p>
                  <ul className={styles.list}>
                    {actionEntries.map((entry) => (
                      <NotificationRow
                        key={entry.key}
                        entry={entry}
                        compact
                        onOpen={handleOpenItem}
                      />
                    ))}
                  </ul>
                </div>
                {updateEntries.length > 0 && (
                  <div className={styles.section}>
                    <p className={styles.sectionCaption}>Cập nhật</p>
                    <ul className={styles.list}>
                      {updateEntries.map((entry) => (
                        <NotificationRow
                          key={entry.key}
                          entry={entry}
                          compact
                          onOpen={handleOpenItem}
                        />
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : !filteredEntries.length ? (
              <p className={styles.none}>
                {tab === 'review'
                  ? 'Không có việc cần phản hồi trong các thông báo gần nhất.'
                  : 'Bạn đã đọc hết các thông báo gần nhất.'}
              </p>
            ) : (
              <ul className={styles.list}>
                {filteredEntries.map((entry) => (
                  <NotificationRow key={entry.key} entry={entry} compact onOpen={handleOpenItem} />
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className={styles.footer}>
          <Link to="/thong-bao" className={styles.all} onClick={close}>
            <span>Xem tất cả thông báo</span>
            <Icon name="arrowRight" />
          </Link>
        </div>
      </div>
    </>
  );
}
