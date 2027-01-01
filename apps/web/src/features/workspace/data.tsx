import { getWorkspaceData } from './api';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Icon } from '../../components/icons';
import { Button } from '../../components/ui';
import uiStyles from '../../components/ui.module.css';
import { useSession } from '../auth/api';
import { Control } from './forms';
import filterStyles from './list-filters.module.css';
import styles from './workspace.module.css';

export interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export interface FilterOptions {
  replace?: boolean;
}

export function useWorkspaceQuery<T>(
  path: string,
  enabled = true,
  refresh?: (data: T) => number | false,
) {
  const userId = useSession().data?.user?.id;
  return useQuery<T>({
    queryKey: ['workspace', userId, path],
    enabled: Boolean(userId) && enabled,
    refetchInterval: ({ state: { data } }) => (data != null && refresh ? refresh(data) : false),
    queryFn: ({ signal }) => getWorkspaceData<T>(path, signal),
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
  searchPlaceholder = 'Nhập từ khóa…',
  statuses,
  initialStatus,
  onFilter,
  chips,
  onClear,
}: {
  children?: ReactNode;
  search?: string;
  searchPlaceholder?: string;
  statuses?: Record<string, string>;
  initialStatus?: string;
  onFilter: (values: FormData, options?: FilterOptions) => void;
  chips?: FilterChip[];
  onClear?: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const incomingSearch = search ?? '';
  const [draftSearch, setDraftSearch] = useState(incomingSearch);
  const [prevIncomingSearch, setPrevIncomingSearch] = useState(incomingSearch);
  const [lastSentSearch, setLastSentSearch] = useState<string | null>(null);

  if (incomingSearch !== prevIncomingSearch) {
    setPrevIncomingSearch(incomingSearch);
    const fromThisInput =
      incomingSearch === draftSearch.trim() ||
      (lastSentSearch !== null &&
        (incomingSearch === lastSentSearch ||
          (lastSentSearch.startsWith(incomingSearch) && incomingSearch.length >= 60)));
    if (fromThisInput) {
      if (incomingSearch === lastSentSearch) setLastSentSearch(null);
    } else {
      setLastSentSearch(null);
      setDraftSearch(incomingSearch);
    }
  }

  const [draftStatus, setDraftStatus] = useSyncedState(initialStatus ?? '');

  const cancelTimer = () => {
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  };

  useEffect(() => {
    window.addEventListener('popstate', cancelTimer);
    return () => {
      window.removeEventListener('popstate', cancelTimer);
      cancelTimer();
    };
  }, []);

  const flush = (replace: boolean) => {
    cancelTimer();
    if (!formRef.current) return;
    const values = new FormData(formRef.current);
    if (search !== undefined) setLastSentSearch(String(values.get('q') ?? '').trim());
    onFilter(values, replace ? { replace: true } : undefined);
  };

  const handleFormChange = (event: FormEvent<HTMLFormElement>) => {
    const target = event.target;
    if (
      target instanceof HTMLInputElement &&
      (target.type === 'search' || target.type === 'text')
    ) {
      cancelTimer();
      timerRef.current = window.setTimeout(() => flush(true), 300);
      return;
    }
    flush(false);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    flush(true);
  };

  return (
    <search aria-label="Bộ lọc danh sách">
      <form
        ref={formRef}
        className={filterStyles.row}
        onChange={handleFormChange}
        onSubmit={handleSubmit}
      >
        {search !== undefined && (
          <Control
            type="search"
            name="q"
            label="Tìm kiếm"
            placeholder={searchPlaceholder}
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
        {onClear && chips && chips.length > 0 && (
          <Button
            type="button"
            tone="quiet"
            onClick={() => {
              cancelTimer();
              setLastSentSearch(null);
              setDraftSearch('');
              setDraftStatus('');
              onClear();
            }}
          >
            Xóa bộ lọc
          </Button>
        )}
      </form>
      {chips && chips.length > 0 && (
        <div className={styles.filterChips} aria-label="Bộ lọc đang bật">
          {chips.map((chip) => (
            <button
              key={chip.key}
              data-chip={chip.key}
              type="button"
              className={styles.filterChip}
              onClick={() => {
                cancelTimer();
                if (chip.key === 'q') {
                  setLastSentSearch(null);
                  setDraftSearch('');
                }
                chip.onRemove();
              }}
            >
              <span className={styles.srOnly}>Bỏ lọc </span>
              <span>{chip.label}</span>
              <Icon name="x" />
            </button>
          ))}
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
  totalLabel,
}: {
  page: number;
  total: number;
  size?: number;
  onChange: (page: number) => void;
  /** Đơn vị đếm để hiện thêm tổng số, ví dụ "tài khoản". */
  totalLabel?: string;
}) {
  const last = Math.max(1, Math.ceil(total / size));
  if (page === 1 && last === 1) return null;
  return (
    <nav aria-label="Trang kết quả" className={styles.actions} data-pager>
      <Button
        type="button"
        tone="secondary"
        className={uiStyles.pagerButton}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Trang trước
      </Button>
      <span>
        Trang {page} / {last}
        {totalLabel && ` · ${total.toLocaleString('vi-VN')} ${totalLabel}`}
      </span>
      <Button
        type="button"
        tone="secondary"
        className={uiStyles.pagerButton}
        disabled={page >= last}
        onClick={() => onChange(page + 1)}
      >
        Trang sau
      </Button>
    </nav>
  );
}
