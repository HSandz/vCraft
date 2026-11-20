import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { apiFetch } from '../../lib/api';
import { useSession } from '../auth/api';
import { Button } from '../../components/ui';
import { Control } from './forms';
import styles from './workspace.module.css';

export function useWorkspaceQuery<T>(path: string, enabled = true) {
  const userId = useSession().data?.user?.id;
  return useQuery({
    queryKey: ['workspace', userId, path],
    enabled: Boolean(userId) && enabled,
    queryFn: ({ signal }) => apiFetch<T>(path, { signal }),
  });
}

export function useListParams() {
  const [params, setParams] = useSearchParams();
  const raw = Number(params.get('trang'));
  const page = Number.isSafeInteger(raw) && raw > 0 ? raw : 1;
  return { params, setParams, page };
}

export function ListFilters({
  children,
  search,
  statuses,
  initialStatus,
  onFilter,
}: {
  children?: ReactNode;
  search?: string;
  statuses?: Record<string, string>;
  initialStatus?: string;
  onFilter: (values: FormData) => void;
}) {
  return (
    <form
      className={styles.filters}
      onSubmit={(event) => {
        event.preventDefault();
        onFilter(new FormData(event.currentTarget));
      }}
    >
      {search !== undefined && (
        <Control type="search" name="q" label="Tìm kiếm" defaultValue={search} maxLength={80} />
      )}
      {statuses && (
        <Control name="status" label="Trạng thái" as="select" defaultValue={initialStatus}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(statuses).map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </Control>
      )}
      {children}
      <Button tone="secondary">Áp dụng bộ lọc</Button>
    </form>
  );
}

export function ListPager({
  page,
  total,
  size = 20,
  onChange,
}: {
  page: number;
  total: number;
  size?: number;
  onChange: (page: number) => void;
}) {
  const last = Math.max(1, Math.ceil(total / size));
  if (page === 1 && last === 1) return null;
  return (
    <nav aria-label="Trang kết quả" className={styles.actions}>
      <Button tone="quiet" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Trang trước
      </Button>
      <span>
        Trang {page} / {last}
      </span>
      <Button tone="quiet" disabled={page >= last} onClick={() => onChange(page + 1)}>
        Trang sau
      </Button>
    </nav>
  );
}
