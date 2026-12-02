import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AnnounceContext } from './announce-context';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link, NavLink, useLocation } from 'react-router';
import { Icon } from '../../components/icons';
import { ChrysanthemumMark, PatternBand, Seal } from '../../components/ornament';
import { EmptyState } from '../../components/empty-state';
import { ErrorState, Loading, Notice } from '../../components/ui';
import { useMinWidth } from '../../lib/media-query';
import { roleLabel, useSession, WORKSPACE_ONLY_ROLES, type User } from '../auth/api';
import { useWorkspaceNavBadges } from './work-items';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { currentLink, roleLinkGroups } from './navigation';
import styles from './workspace.module.css';

export function Workspace({
  title,
  back,
  actions,
  children,
}: {
  title: string;
  /** Đường quay lại duy nhất của trang chi tiết, luôn đặt ngay trên tiêu đề. */
  back?: { to: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}) {
  const meta = useQuery({
    queryKey: ['meta'],
    queryFn: () => apiFetch<{ demo: boolean }>('/api/health/meta'),
    staleTime: Infinity,
    retry: false,
  });
  const { data } = useSession();
  const user = data?.user;
  const wide = useMinWidth(768);
  const location = useLocation();
  // Lời báo thuộc đúng mục lịch sử vừa thao tác (đổi bản ghi hay bộ lọc là mất). Thao tác chuyển trang
  // gửi lời báo theo `state` của lần chuyển để trang đích hiện.
  const [notice, setNotice] = useState<{ text: string; at: string } | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const announce = useCallback(
    (text: string) => setNotice({ text, at: location.key }),
    [location.key],
  );
  const message =
    notice?.at === location.key
      ? notice.text
      : (location.state as { notice?: string } | null)?.notice;
  useEffect(() => {
    // Nút vừa bấm có thể ở cuối trang: đưa lời báo vào khung nhìn.
    if (message) noticeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [message]);

  return (
    <div className={styles.workspace}>
      <title>{title.replace(/^Minh họa ·\s*/, '') + ' · vBloom'}</title>
      {meta.data?.demo && (
        <div className={styles.demoStrip} role="note">
          <div className={styles.demoStripInner}>
            <span className={styles.demoBadge}>Dữ liệu minh họa</span>
            <span>Nội dung vườn, lô hoa và đơn hàng thuộc bộ trình diễn làng hoa Tây Tựu.</span>
          </div>
        </div>
      )}
      <div className={styles.inner}>
        <header className={styles.heading}>
          <div>
            {back && (
              <Link to={back.to} className={styles.back}>
                <Icon name="arrowLeft" />
                {back.label}
              </Link>
            )}
            <div className={styles.pageTitle}>
              <h1>{title.replace(/^Minh họa ·\s*/, '')}</h1>
            </div>
          </div>
          {actions}
        </header>
        {user && <WorkspaceNav user={user} wide={wide} />}
        <div className={styles.content}>
          {message && (
            <div ref={noticeRef} className={styles.announce}>
              <Notice tone="success">{message}</Notice>
            </div>
          )}
          <AnnounceContext.Provider value={announce}>{children}</AnnounceContext.Provider>
        </div>
      </div>
    </div>
  );
}

function WorkspaceNav({ user, wide }: { user: User; wide: boolean }) {
  const id = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const { byRoute } = useWorkspaceNavBadges(user);
  const groups = roleLinkGroups(user);

  useEffect(() => {
    const panel = sheet.current;
    if (panel?.matches(':popover-open')) panel.hidePopover();
  }, [pathname]);

  if (groups.every((group) => group.items.length === 0)) return null;
  const list = groups.map((group, index) => {
    const groupId = group.label ? `${id}-g${index}` : undefined;
    return (
      <div key={group.label ?? `group-${index}`} className={styles.navGroup}>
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
  });

  const isBoard = user.role !== 'shipper' && WORKSPACE_ONLY_ROLES.includes(user.role);

  if (wide)
    return (
      <nav className={styles.navigation} data-theme="dark" aria-label="Không gian làm việc">
        <PatternBand tone="dark" className={styles.sidebarBand} />
        <div className={styles.sidebarHead}>
          <div className={styles.sidebarBrand}>
            <span className={styles.sidebarLogo} aria-hidden="true">
              <ChrysanthemumMark size={18} />
            </span>
            <span>vBloom · Tây Tựu</span>
          </div>
          <div className={styles.sidebarContext}>
            <div className={styles.sidebarContextText}>
              <strong>{user.fullName}</strong>
              <span>{roleLabel[user.role]}</span>
            </div>
            {isBoard && <Seal size="sm" label="BQL" />}
          </div>
        </div>
        <div className={styles.sidebarLinks}>{list}</div>
      </nav>
    );

  const current = currentLink(groups, pathname);
  // Thông báo đã có chuông trên header nên không tính vào số của nút chuyển mục.
  const waiting = groups
    .flatMap((group) => group.items)
    .filter((item) => item.to !== '/thong-bao' && item !== current && byRoute[item.to]).length;
  return (
    <nav className={styles.switcher} aria-label="Không gian làm việc">
      <button type="button" className={styles.switchButton} popoverTarget={id + '-sheet'}>
        <span className={styles.navIcon} aria-hidden="true">
          <Icon name={current?.icon ?? 'layoutGrid'} />
        </span>
        <span className={styles.switchCurrent}>
          <span className={styles.srOnly}>Chuyển mục, đang ở </span>
          {current?.label ?? 'Chọn mục'}
        </span>
        <span className={styles.switchHint}>
          {waiting > 0 && (
            <>
              <span className={styles.navBadge} aria-hidden="true">
                {waiting}
              </span>
              <span className={styles.srOnly}>, {waiting} mục khác có việc cần xử lý</span>
            </>
          )}
          <Icon name="chevron" />
        </span>
      </button>
      <div ref={sheet} id={id + '-sheet'} popover="auto" className={styles.sheet}>
        <div className={styles.sheetHead}>
          <strong>Chuyển mục</strong>
          <button
            type="button"
            popoverTarget={id + '-sheet'}
            popoverTargetAction="hide"
            aria-label="Đóng"
          >
            <Icon name="close" />
          </button>
        </div>
        {/* Bấm đúng mục đang mở không đổi đường dẫn nên phải đóng bảng ngay khi bấm liên kết. */}
        <div
          className={styles.sheetList}
          onClick={(event) => {
            if ((event.target as Element).closest('a')) sheet.current?.hidePopover();
          }}
        >
          {list}
        </div>
      </div>
    </nav>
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
      <EmptyState title={emptyTitle}>{next}</EmptyState>
    );
  }
  return children(query.data);
}
