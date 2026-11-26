import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { NavLink, useLocation } from 'react-router';
import { Icon } from '../../components/icons';
import { Empty, ErrorState, Loading } from '../../components/ui';
import { roleLabel, useSession } from '../auth/api';
import { useWorkspaceNavBadges } from './work-items';
import { roleLinkGroups } from './navigation';
import styles from './workspace.module.css';

export function Workspace({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { data } = useSession();
  const user = data?.user;
  const titleId = useId();
  const navBaseId = useId();
  const nav = useRef<HTMLElement>(null);
  const manualScroll = useRef(false);
  const { pathname } = useLocation();
  const role = user?.role;
  const { byRoute } = useWorkspaceNavBadges(user);
  const groups = user ? roleLinkGroups(user) : [];
  const badgeKey = groups
    .flatMap((group) => group.items.map((item) => `${item.to}:${byRoute[item.to]?.count ?? ''}`))
    .join('|');

  useEffect(() => {
    manualScroll.current = false;
  }, [pathname]);

  useEffect(() => {
    const list = nav.current;
    if (!list || !role) return;
    const align = () => {
      if (manualScroll.current) return;
      const active = list.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!active || list.scrollWidth <= list.clientWidth) return;
      // Đưa tab đang chọn vào giữa dải cuộn ngang ở mobile mà không cuộn dọc toàn trang.
      const listRect = list.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const targetLeft =
        list.scrollLeft +
        (activeRect.left - listRect.left) -
        (list.clientWidth - activeRect.width) / 2;
      const maxScroll = list.scrollWidth - list.clientWidth;
      list.scrollTo({ left: Math.max(0, Math.min(targetLeft, maxScroll)), behavior: 'auto' });
    };
    align();
    let mounted = true;
    void document.fonts?.ready.then(() => {
      if (mounted) align();
    });
    return () => {
      mounted = false;
    };
  }, [pathname, role, badgeKey]);

  useEffect(() => {
    // Mép mờ chỉ báo còn mục cuộn được dùng hoạt ảnh theo cuộn; khi trình duyệt không hỗ trợ hoặc
    // đang bật prefers-reduced-motion thì cập nhật qua IntersectionObserver.
    const list = nav.current;
    if (!list || !role) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (CSS.supports('animation-timeline', 'scroll()') && !reduced) {
      list.classList.remove(styles.moreStart, styles.moreEnd);
      return;
    }
    const anchors = list.querySelectorAll('a');
    const first = anchors[0];
    const last = anchors[anchors.length - 1];
    if (!first || !last) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries)
          list.classList.toggle(
            target === first ? styles.moreStart : styles.moreEnd,
            intersectionRatio < 1,
          );
      },
      { root: list, threshold: 1, rootMargin: '1px' },
    );
    observer.observe(first);
    observer.observe(last);
    return () => observer.disconnect();
  }, [pathname, role]);

  return (
    <div className={styles.workspace}>
      <title>{title + ' · vBloom'}</title>
      <div className={styles.inner}>
        <header className={styles.heading}>
          <div>
            {user && <p>{roleLabel[user.role]}</p>}
            <h1 id={titleId}>{title}</h1>
          </div>
          {actions}
        </header>
        {user && (
          <nav
            ref={nav}
            className={styles.navigation}
            aria-label="Không gian làm việc"
            onPointerDown={() => {
              manualScroll.current = true;
            }}
            onTouchStart={() => {
              manualScroll.current = true;
            }}
            onWheel={() => {
              manualScroll.current = true;
            }}
            onKeyDown={() => {
              manualScroll.current = true;
            }}
          >
            {groups.map((group, groupIndex) => {
              const groupId = group.label ? `${navBaseId}-g${groupIndex}` : undefined;
              return (
                <div key={group.label ?? `group-${groupIndex}`} className={styles.navGroup}>
                  {group.label && (
                    <span id={groupId} className={styles.navGroupLabel}>
                      {group.label}
                    </span>
                  )}
                  <ul className={styles.navGroupList} aria-labelledby={groupId}>
                    {group.items.map(({ to, label, icon, end }) => {
                      const badge = byRoute[to];
                      return (
                        <li key={to}>
                          <NavLink to={to} end={end}>
                            <span className={styles.navIcon} aria-hidden="true">
                              <Icon name={icon} />
                            </span>
                            <span className={styles.navLabel}>{label}</span>
                            {badge && (
                              <>
                                <span
                                  className={`${styles.navBadge} ${
                                    badge.tone === 'danger' ? styles.navBadgeDanger : ''
                                  }`.trim()}
                                  aria-hidden="true"
                                >
                                  {badge.count > 99 ? '99+' : badge.count}
                                </span>
                                <span className={styles.srOnly}> {badge.label}</span>
                              </>
                            )}
                          </NavLink>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </nav>
        )}
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  );
}

export function QueryContent<T>({
  query,
  empty,
  emptyTitle = 'Chưa có dữ liệu',
  emptyLine,
  next,
  children,
}: {
  query: UseQueryResult<T>;
  empty?: (data: T) => boolean;
  emptyTitle?: string;
  /** Khi có, trạng thái rỗng chỉ là một dòng chữ thay vì khung đầy đủ (danh sách nhỏ nằm trong một nhóm). */
  emptyLine?: string;
  next?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <Loading label="Đang tải dữ liệu…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  if (empty?.(query.data)) {
    return emptyLine ? (
      <p className={styles.shortline}>{emptyLine}</p>
    ) : (
      <Empty title={emptyTitle}>{next}</Empty>
    );
  }
  return children(query.data);
}
