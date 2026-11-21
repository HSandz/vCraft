import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { NavLink } from 'react-router';
import { Empty, ErrorState, Loading } from '../../components/ui';
import { roleLabel, useSession } from '../auth/api';
import { roleLinks } from './navigation';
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
  useEffect(() => {
    // Mép mờ chỉ báo còn mục cuộn được dùng hoạt ảnh theo cuộn; trình duyệt chưa có thì đánh dấu bằng observer.
    const list = nav.current;
    if (!list || !role || CSS.supports('animation-timeline', 'scroll()')) return;
    const first = list.firstElementChild;
    const last = list.lastElementChild;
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
            {roleLinks(user).map(({ to, label, end }) => (
              <NavLink key={to} to={to} end={end}>
                {label}
              </NavLink>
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
