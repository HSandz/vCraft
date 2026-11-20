import { useId, type ReactNode } from 'react';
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
          <nav className={styles.navigation} aria-label="Không gian làm việc">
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
  next,
  children,
}: {
  query: UseQueryResult<T>;
  empty?: (data: T) => boolean;
  emptyTitle?: string;
  next?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <Loading label="Đang tải dữ liệu…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  if (empty?.(query.data)) return <Empty title={emptyTitle}>{next}</Empty>;
  return children(query.data);
}
