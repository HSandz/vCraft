import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AnnounceContext } from './announce-context';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link, NavLink, useLocation } from 'react-router';
import { BrandImage } from '../../components/brand-image';
import { Icon } from '../../components/icons';
import { ChrysanthemumMark, PatternBand, Seal } from '../../components/ornament';
import { EmptyState } from '../../components/empty-state';
import { ErrorState, Loading, Notice } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { useMinWidth } from '../../lib/media-query';
import { roleLabel, useSession, WORKSPACE_ONLY_ROLES, type User } from '../auth/api';
import { inboxRoles, useInbox } from '../messaging/api';
import { useNotifications } from '../notifications/api';
import { CommandSearch } from './command-search';
import { currentLink, roleLinkGroups, workspaceBreadcrumbs } from './navigation';
import { artisanWorkQueryOptions, useWorkspaceNavBadges } from './work-items';
import styles from './workspace.module.css';

const SIDEBAR_COLLAPSE_KEY = 'vbloom.ws.sidebar-collapsed';

function readCollapsedPreference(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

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
  const [collapsed, setCollapsed] = useState(readCollapsedPreference);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // Bỏ qua khi trình duyệt chặn storage.
      }
      return next;
    });
  };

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

  const cleanTitle = title.replace(/^Minh họa ·\s*/, '');

  return (
    <div className={styles.workspace}>
      <title>{cleanTitle + ' · vBloom'}</title>
      {user && <WorkspaceTopbar user={user} title={cleanTitle} />}
      {meta.data?.demo && (
        <div className={styles.demoStrip} role="note">
          <div className={styles.demoStripInner}>
            <span className={styles.demoBadge}>Dữ liệu minh họa</span>
            <span>Nội dung vườn, lô hoa và đơn hàng thuộc bộ trình diễn làng hoa Tây Tựu.</span>
          </div>
        </div>
      )}
      <div className={`${styles.inner} ${wide && collapsed ? styles.innerCollapsed : ''}`.trim()}>
        <header className={styles.heading}>
          <div>
            {back && (
              <Link to={back.to} className={styles.back}>
                <Icon name="arrowLeft" />
                {back.label}
              </Link>
            )}
            <div className={styles.pageTitle}>
              <h1>{cleanTitle}</h1>
            </div>
          </div>
          {actions}
        </header>
        {user && (
          <WorkspaceNav
            user={user}
            wide={wide}
            collapsed={collapsed}
            onToggleCollapsed={toggleCollapsed}
          />
        )}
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

function WorkspaceTopbar({ user, title }: { user: User; title: string }) {
  const { pathname } = useLocation();
  const crumbs = workspaceBreadcrumbs(user, pathname, title);
  const notif = useNotifications(user.id);
  const inboxUnread = useInbox(user);
  const showInbox = user.status === 'active' && inboxRoles.some((role) => role === user.role);
  const unreadNotif = notif.data?.unread ?? 0;

  return (
    <div className={styles.topbar}>
      <nav aria-label="Đường dẫn" className={styles.breadcrumb}>
        <ol>
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <li key={`${crumb.label}-${index}`}>
                {index > 0 && (
                  <span className={styles.crumbSep} aria-hidden="true">
                    /
                  </span>
                )}
                {crumb.to && !isLast ? (
                  <Link to={crumb.to}>{crumb.label}</Link>
                ) : (
                  <span aria-current={isLast ? 'page' : undefined}>{crumb.label}</span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <div className={styles.topbarActions}>
        <CommandSearch user={user} />
        <Link
          to="/thong-bao"
          className={styles.topbarIconLink}
          aria-label={unreadNotif > 0 ? `Thông báo (${unreadNotif} chưa đọc)` : 'Thông báo'}
        >
          <Icon name="bell" />
          {unreadNotif > 0 && (
            <span className={styles.topbarCount} aria-hidden="true">
              {unreadNotif > 99 ? '99+' : unreadNotif}
            </span>
          )}
        </Link>
        {showInbox && (
          <Link
            to="/hop-thu"
            className={styles.topbarIconLink}
            aria-label={inboxUnread > 0 ? `Hộp thư (${inboxUnread} chưa đọc)` : 'Hộp thư'}
          >
            <Icon name="message" />
            {inboxUnread > 0 && (
              <span className={styles.topbarCount} aria-hidden="true">
                {inboxUnread > 99 ? '99+' : inboxUnread}
              </span>
            )}
          </Link>
        )}
        <Link to="/" className={styles.publicLink}>
          Xem trang công khai
        </Link>
      </div>
    </div>
  );
}

function SidebarContextCard({ user, collapsed }: { user: User; collapsed: boolean }) {
  const isArtisan = user.role === 'artisan' || user.role === 'artisan_staff';
  const activeArtisan = isArtisan && user.status === 'active';
  const artisanWork = useQuery(artisanWorkQueryOptions(user.id, activeArtisan));
  const farm = artisanWork.data?.farm;
  const isBoard = user.role !== 'shipper' && WORKSPACE_ONLY_ROLES.includes(user.role);

  const thumbUrl = farm?.avatar?.thumb ?? farm?.coverPhoto?.thumb;
  const primaryTitle = isArtisan
    ? (farm?.name ?? user.fullName)
    : isBoard
      ? 'Ban quản lý làng hoa'
      : user.fullName;
  const secondaryText = isArtisan
    ? roleLabel[user.role]
    : isBoard
      ? `${user.fullName} · ${roleLabel[user.role]}`
      : user.role === 'buyer'
        ? 'Sổ đặt hoa · Khách mua'
        : roleLabel[user.role];

  return (
    <div className={styles.sidebarContext}>
      {isArtisan && (
        <span className={styles.sidebarAvatar} aria-hidden="true">
          {thumbUrl ? (
            <img src={thumbUrl} alt="" width={36} height={36} loading="lazy" />
          ) : (
            <BrandImage
              name="hands-kraft"
              alt=""
              sizes="36px"
              className={styles.sidebarAvatarImg}
            />
          )}
        </span>
      )}
      <div className={collapsed ? styles.srOnly : styles.sidebarContextText}>
        <strong>{primaryTitle}</strong>
        <span>{secondaryText}</span>
        {isArtisan && farm?.visitStatus && (
          <span className={styles.sidebarVisit}>{farm.visitStatus.label}</span>
        )}
      </div>
      {isBoard && !collapsed && <Seal size="sm" label="BQL" />}
    </div>
  );
}

function WorkspaceNav({
  user,
  wide,
  collapsed,
  onToggleCollapsed,
}: {
  user: User;
  wide: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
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

  const renderList = (isCollapsed: boolean) =>
    groups.map((group, index) => {
      const groupId = group.label ? `${id}-g${index}` : undefined;
      return (
        <div key={group.label ?? `group-${index}`} className={styles.navGroup}>
          {group.label && (
            <span id={groupId} className={isCollapsed ? styles.srOnly : styles.navGroupLabel}>
              {group.label}
            </span>
          )}
          <ul className={styles.navGroupList} aria-labelledby={groupId}>
            {group.items.map(({ to, label, icon, end }) => {
              const badge = byRoute[to];
              return (
                <li key={to}>
                  <NavLink to={to} end={end} title={isCollapsed ? label : undefined}>
                    <span className={styles.navIcon} aria-hidden="true">
                      <Icon name={icon} />
                    </span>
                    <span className={isCollapsed ? styles.srOnly : styles.navLabel}>{label}</span>
                    {badge && (
                      <>
                        <span
                          className={`${styles.navBadge} ${
                            badge.tone === 'danger' ? styles.navBadgeDanger : ''
                          } ${isCollapsed ? styles.navBadgeCompact : ''}`.trim()}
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

  if (wide)
    return (
      <nav
        className={`${styles.navigation} ${collapsed ? styles.navigationCollapsed : ''}`.trim()}
        data-theme="dark"
        aria-label="Không gian làm việc"
      >
        <PatternBand tone="dark" className={styles.sidebarBand} />
        <div className={styles.sidebarHead}>
          <div className={styles.sidebarBrandRow}>
            <div className={styles.sidebarBrand}>
              <span className={styles.sidebarLogo} aria-hidden="true">
                <ChrysanthemumMark size={18} />
              </span>
              {!collapsed && <span>vBloom · Tây Tựu</span>}
            </div>
            <button
              type="button"
              className={styles.collapseBtn}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              onClick={onToggleCollapsed}
            >
              <Icon name="panelLeft" />
            </button>
          </div>
          <SidebarContextCard user={user} collapsed={collapsed} />
        </div>
        <div className={styles.sidebarLinks}>{renderList(collapsed)}</div>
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
        <div className={styles.sheetDarkHead} data-theme="dark">
          <PatternBand tone="dark" />
          <div className={styles.sheetHead}>
            <strong>Chuyển mục · vBloom Tây Tựu</strong>
            <button
              type="button"
              popoverTarget={id + '-sheet'}
              popoverTargetAction="hide"
              aria-label="Đóng"
            >
              <Icon name="close" />
            </button>
          </div>
        </div>
        {/* Bấm đúng mục đang mở không đổi đường dẫn nên phải đóng bảng ngay khi bấm liên kết. */}
        <div
          className={styles.sheetList}
          onClick={(event) => {
            if ((event.target as Element).closest('a')) sheet.current?.hidePopover();
          }}
        >
          {renderList(false)}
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
