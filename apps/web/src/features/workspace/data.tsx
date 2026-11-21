import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Icon } from '../../components/icons';
import { Button } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { useSession } from '../auth/api';
import { Control } from './forms';
import styles from './workspace.module.css';

export interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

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

/** Đồng bộ trạng thái điều khiển lọc cục bộ với tham số URL (cập nhật ngay khi đổi, tự đặt lại khi xóa lọc). */
export function useSyncedState<T>(incoming: T): [T, (next: T) => void] {
  const [prev, setPrev] = useState(incoming);
  const [value, setValue] = useState(incoming);
  if (incoming !== prev) {
    setPrev(incoming);
    setValue(incoming);
  }
  return [value, setValue];
}

export function ListFilters({
  children,
  search,
  statuses,
  initialStatus,
  onFilter,
  chips,
  onClear,
}: {
  children?: ReactNode;
  search?: string;
  statuses?: Record<string, string>;
  initialStatus?: string;
  onFilter: (values: FormData) => void;
  chips?: FilterChip[];
  onClear?: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const [draftSearch, setDraftSearch] = useSyncedState(search ?? '');
  const [draftStatus, setDraftStatus] = useSyncedState(initialStatus ?? '');

  useEffect(
    () => () => {
      if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const flush = () => {
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    if (!formRef.current) return;
    onFilter(new FormData(formRef.current));
  };

  const handleFormChange = (event: FormEvent<HTMLFormElement>) => {
    const target = event.target;
    if (
      target instanceof HTMLInputElement &&
      (target.type === 'search' || target.type === 'text')
    ) {
      setDraftSearch(target.value);
      if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(flush, 300);
      return;
    }
    flush();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    flush();
  };

  return (
    <search aria-label="Bộ lọc danh sách">
      <form
        ref={formRef}
        className={styles.filters}
        onChange={handleFormChange}
        onSubmit={handleSubmit}
      >
        {search !== undefined && (
          <Control
            type="search"
            name="q"
            label="Tìm kiếm"
            value={draftSearch}
            onChange={(event) => setDraftSearch(event.target.value)}
            maxLength={80}
          />
        )}
        {statuses && (
          <Control
            name="status"
            label="Trạng thái"
            as="select"
            value={draftStatus}
            onChange={(event) => setDraftStatus(event.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(statuses).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </Control>
        )}
        {children}
      </form>
      {chips && chips.length > 0 && (
        <div className={styles.filterChips} aria-label="Bộ lọc đang bật">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className={styles.filterChip}
              onClick={chip.onRemove}
            >
              <span className={styles.srOnly}>Bỏ lọc </span>
              <span>{chip.label}</span>
              <Icon name="x" />
            </button>
          ))}
          {onClear && (
            <Button type="button" tone="quiet" onClick={onClear}>
              Xóa bộ lọc
            </Button>
          )}
        </div>
      )}
    </search>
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
