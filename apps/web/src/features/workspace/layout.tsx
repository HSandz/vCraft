import { Fragment, useEffect, useId, useRef, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { NavLink } from 'react-router';
import { Icon } from '../../components/icons';
import { Empty, ErrorState, Loading } from '../../components/ui';
import { roleLabel, useSession } from '../auth/api';
import { useWorkspaceBadges } from './badges';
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
  const nav = useRef<HTMLElement>(null);
  const role = user?.role;
  const { byRoute } = useWorkspaceBadges(user);

  useEffect(() => {
    // Mép mờ chỉ báo còn mục cuộn được dùng hoạt ảnh theo cuộn; trình duyệt chưa có thì đánh dấu bằng observer.
    const list = nav.current;
    if (!list || !role || CSS.supports('animation-timeline', 'scroll()')) return;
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
  }, [role]);

  const groups = user ? roleLinkGroups(user) : [];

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
          <nav ref={nav} className={styles.navigation} aria-label="Không gian làm việc">
            {groups.map((group, groupIndex) => (
              <Fragment key={group.label ?? `group-${groupIndex}`}>
                {group.label && (
                  <span className={styles.navGroupLabel} aria-hidden="true">
                    {group.label}
                  </span>
                )}
                {group.items.map(({ to, label, icon, end }) => {
                  const badge = byRoute[to] ?? 0;
                  return (
                    <NavLink key={to} to={to} end={end}>
                      <span className={styles.navIcon} aria-hidden="true">
                        <Icon name={icon} />
                      </span>
                      <span className={styles.navLabel}>{label}</span>
                      {badge > 0 && (
                        <span className={styles.navBadge} aria-label={`${badge} mục`}>
                          {badge > 99 ? '99+' : badge}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </Fragment>
            ))}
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
