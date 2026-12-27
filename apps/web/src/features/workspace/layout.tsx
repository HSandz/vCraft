import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AnnounceContext } from './announce-context';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigation, useNavigationType } from 'react-router';
import { BrandImage } from '../../components/brand-image';
import { Icon } from '../../components/icons';
import { PatternBand } from '../../components/ornament';
import { EmptyState } from '../../components/empty-state';
import { TabIndicator, TabLabel } from '../../components/tabs';
import { ErrorState, Loading } from '../../components/ui';

import { useMinWidth } from '../../lib/media-query';
import { notify } from '../../lib/notify';
import { preloadPath } from '../../lib/route-preload';
import { useTabStrip } from '../../lib/use-active-in-view';
import { useDelayedFlag } from '../../lib/use-delayed-flag';
import { isWorkspacePath } from '../../lib/workspace-path';
import { farmRoleLabel, roleLabel, useSession, type User } from '../auth/api';
import { CommandSearch } from './command-search';
import {
  currentLink,
  consoleTone,
  hasReturnBreadcrumb,
  inFarmChannel,
  isTopLevelWorkspaceRoute,
  linkBadge,
  mobileTabNavigation,
  rememberChannel,
  resolveTopbarCrumbs,
  roleLinkGroups,
  sectionPage,
  workspaceBreadcrumbs,
  type WorkspaceBack,
  type WorkspaceLink,
} from './navigation';
import { artisanWorkQueryOptions, isBoardRole, useWorkspaceNavBadges } from './work-items';
import styles from './workspace.module.css';

const SIDEBAR_COLLAPSE_KEY = 'vbloom.ws.sidebar-collapsed';
const SIDEBAR_GROUPS_KEY = 'vbloom.ws.sidebar-groups';

function boardRoleText(role: User['role']) {
  return role === 'admin' ? roleLabel.admin : `${roleLabel.admin} · ${roleLabel[role]}`;
}

function readCollapsedPreference(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

function readCollapsedGroups(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_GROUPS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

type ShellState = { wide: boolean };
/** Có giá trị khi trang nằm trong `WorkspaceShell`: khung và thanh bên đã có, trang chỉ vẽ phần riêng. */
const ShellContext = createContext<ShellState | null>(null);
/** Ghi nhớ mục cha gần nhất đã dựng xong để không chạy lại hiệu ứng xuất hiện của `<h1>` khi đổi tab trong cùng mục. */
let lastWorkspaceSection: string | null = null;

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(readCollapsedPreference);
  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // Bỏ qua khi trình duyệt chặn storage.
      }
      return next;
    });
  }, []);
  return [collapsed, toggle] as const;
}

/**
 * Khung khu làm việc: nền, lưới và thanh bên. Dựng một lần cho mọi trang khu làm việc (route khung
 * trong `app.tsx`), nên khi chuyển mục chỉ vùng nội dung đổi; thanh bên, ảnh nhà vườn và vị trí cuộn
 * của danh sách mục giữ nguyên, không chạy lại hiệu ứng xuất hiện.
 */
function WorkspaceFrame({ children }: { children: ReactNode }) {
  const session = useSession();
  const user = session.data?.user;
  const { pathname } = useLocation();
  const wide = useMinWidth(1000);
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const currentSection = user ? (sectionPage(user, pathname)?.link.to ?? null) : null;
  useEffect(() => {
    lastWorkspaceSection = currentSection;
  }, [currentSection]);
  useEffect(
    () => () => {
      lastWorkspaceSection = null;
    },
    [],
  );
  return (
    <ShellContext.Provider value={{ wide }}>
      <div
        className={styles.workspace}
        data-workspace={wide && collapsed ? 'compact' : 'expanded'}
        data-console={consoleTone(user, pathname)}
      >
        <div className={`${styles.inner} ${wide && collapsed ? styles.innerCollapsed : ''}`.trim()}>
          {user ? (
            <WorkspaceNav
              user={user}
              wide={wide}
              collapsed={collapsed}
              onToggleCollapsed={toggleCollapsed}
            />
          ) : (
            // Phiên còn đang tải: giữ chỗ thanh bên đúng bề rộng để nội dung không bị đẩy ngang khi
            // thanh bên thật xuất hiện.
            session.isPending && wide && <NavPlaceholder collapsed={collapsed} />
          )}
          <div className={styles.outlet}>{children}</div>
        </div>
      </div>
    </ShellContext.Provider>
  );
}

function NavPlaceholder({ collapsed }: { collapsed: boolean }) {
  return (
    <nav
      className={`${styles.navigation} ${collapsed ? styles.navigationCollapsed : ''}`.trim()}
      data-theme="dark"
      aria-label="Không gian làm việc"
      aria-busy="true"
    >
      <div className={styles.navPlaceholder}>
        <Loading label={collapsed ? '' : 'Đang tải mục…'} />
      </div>
    </nav>
  );
}

/**
 * Route khung của mọi trang khu làm việc. Khi mã trang kế tiếp còn đang tải, chỉ vùng nội dung hiện
 * vòng xoay (sau một khoảng trễ ngắn để lần chuyển nhanh không nháy); thanh bên vẫn dùng được.
 */
export function WorkspaceShell() {
  const navigation = useNavigation();
  const user = useSession().data?.user;
  const { pathname } = useLocation();
  useEffect(() => rememberChannel(user, pathname), [user, pathname]);
  const pending = useDelayedFlag(
    navigation.state === 'loading' && isWorkspacePath(navigation.location.pathname),
  );
  return (
    <WorkspaceFrame>
      {pending ? (
        <div className={styles.content}>
          <Loading label="Đang mở trang…" />
        </div>
      ) : (
        <Outlet />
      )}
    </WorkspaceFrame>
  );
}

export function Workspace({
  title,
  subtitle,
  back,
  actions,
  children,
}: {
  title: string;
  /** Một dòng ngắn dưới tiêu đề (tổng quan Ban quản lý: thứ, ngày dương và âm lịch). */
  subtitle?: ReactNode;
  /** Đường quay lại duy nhất của trang chi tiết, luôn đặt ngay trên tiêu đề. */
  back?: WorkspaceBack;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const shell = useContext(ShellContext);
  const page = (
    <WorkspacePage title={title} subtitle={subtitle} back={back} actions={actions}>
      {children}
    </WorkspacePage>
  );
  // Trang khu làm việc được mở ngoài route khung (route mới chưa gom vào nhóm) vẫn có đủ khung.
  return shell ? page : <WorkspaceFrame>{page}</WorkspaceFrame>;
}

// Trên trang tổng quan, ảnh bìa ngay dưới tiêu đề đã ghi tên vườn.
function farmContextLabel(user: User, includeName = true) {
  const role = user.farm?.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff;
  return includeName ? `${user.farm?.name ?? 'Kênh nhà vườn'} · ${role}` : role;
}

function WorkspacePage({
  title,
  subtitle,
  back,
  actions,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  back?: WorkspaceBack;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { data } = useSession();
  const user = data?.user;
  const wide = useContext(ShellContext)?.wide ?? false;
  const location = useLocation();

  const heading = useRef<HTMLHeadingElement>(null);
  const action = useNavigationType();
  const previousPath = useRef<string | undefined>(undefined);
  const returning = Boolean((location.state as { returnToList?: boolean } | null)?.returnToList);
  useEffect(() => {
    const changedPage = previousPath.current !== location.pathname;
    previousPath.current = location.pathname;
    if (
      changedPage &&
      action !== 'POP' &&
      !returning &&
      !location.hash &&
      document.documentElement.dataset.input === 'keyboard'
    ) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [action, returning, location.pathname, location.hash]);

  // Thao tác chuyển trang (ví dụ xóa sản phẩm, xóa lô nháp) gửi lời báo theo `state`;
  // hiển thị một lần qua toast thay vì chèn dòng thông báo cố định trên đầu trang.
  const announcedKey = useRef<string | null>(null);
  const announce = useCallback((text: string) => {
    notify.success(text);
  }, []);
  const stateNotice = (location.state as { notice?: string } | null)?.notice;
  useEffect(() => {
    if (stateNotice && announcedKey.current !== location.key) {
      announcedKey.current = location.key;
      notify.success(stateNotice);
    }
  }, [stateNotice, location.key]);

  // Trang cấp 1 của Ban quản lý: tiêu đề theo nhãn menu/tab, kèm dải tab của mục.
  const section = user && !back ? sectionPage(user, location.pathname) : null;
  const [steadyHeading] = useState(() =>
    Boolean(section && lastWorkspaceSection === section.link.to),
  );
  const cleanTitle = section
    ? (section.tab.heading ?? section.tab.label)
    : title.replace(/^Minh họa ·\s*/, '');
  const mobileRoleText =
    user && !wide
      ? isBoardRole(user.role)
        ? boardRoleText(user.role)
        : inFarmChannel(user, location.pathname)
          ? farmContextLabel(user, location.pathname !== '/quan-ly')
          : user.role === 'shipper'
            ? roleLabel.shipper
            : null
      : null;

  return (
    <div className={styles.page}>
      <title>{cleanTitle + ' · vBloom'}</title>
      {user && <WorkspaceTopbar user={user} title={cleanTitle} back={back} />}
      <header className={styles.heading}>
        <div>
          {back && (
            <Link to={back.to} state={{ returnToList: true }} className={styles.back}>
              <Icon name="arrowLeft" />
              {back.label}
            </Link>
          )}
          {mobileRoleText && !back && <p className={styles.mobileRoleContext}>{mobileRoleText}</p>}
          <div className={styles.pageTitle}>
            <h1 ref={heading} tabIndex={-1} data-steady-heading={steadyHeading ? '' : undefined}>
              {cleanTitle}
            </h1>
            {/* Điện thoại: hộp thư đã ở header, chỉ thêm nút tìm nhanh mục cạnh tiêu đề thay cho một hàng công cụ riêng. */}
            {user && !wide && <CommandSearch user={user} iconOnly />}
          </div>
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        </div>
        {actions}
      </header>
      <div className={styles.content}>
        {user && section && (section.link.tabs?.length ?? 0) > 1 && (
          <SectionTabs user={user} link={section.link} current={section.tab.to} />
        )}
        <AnnounceContext.Provider value={announce}>{children}</AnnounceContext.Provider>
      </div>
    </div>
  );
}

const VALID_KY = new Set(['7d', '30d', '90d', '12m']);

/** Các trang trong một mục của Ban quản lý: liên kết thật, mỗi trang một địa chỉ. */
function SectionTabs({
  user,
  link,
  current,
}: {
  user: User;
  link: WorkspaceLink;
  current: string;
}) {
  const { search } = useLocation();
  const { byRoute } = useWorkspaceNavBadges(user);
  const { stripRef, indicatorRef } = useTabStrip<HTMLElement>(current, {
    persistKey: `section-tabs:${link.to}`,
  });
  const currentKy = new URLSearchParams(search).get('ky');
  const tabDestination = (to: string) => {
    if (link.to !== '/quan-tri' || !currentKy || !VALID_KY.has(currentKy)) return to;
    if (to === '/quan-tri' && currentKy === '12m') return to;
    return currentKy === '30d' ? to : `${to}?ky=${encodeURIComponent(currentKy)}`;
  };
  return (
    <nav
      ref={stripRef}
      className={styles.sectionTabs}
      aria-label={`Các trang trong mục ${link.label}`}
    >
      {link.tabs!.map((tab) => {
        const badge = byRoute[tab.to];
        return (
          <Link
            key={tab.to}
            to={tabDestination(tab.to)}
            aria-current={tab.to === current ? 'page' : undefined}
          >
            <TabLabel>{tab.label}</TabLabel>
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
          </Link>
        );
      })}
      <TabIndicator ref={indicatorRef} />
    </nav>
  );
}

function WorkspaceTopbar({
  user,
  title,
  back,
}: {
  user: User;
  title: string;
  back?: WorkspaceBack;
}) {
  const { pathname } = useLocation();
  const showBreadcrumb = Boolean(back) || !isTopLevelWorkspaceRoute(user, pathname);
  const crumbs = showBreadcrumb
    ? resolveTopbarCrumbs(workspaceBreadcrumbs(user, pathname, title), back, title)
    : [];

  if (!showBreadcrumb || !crumbs.length) return null;
  const canReplaceBack = hasReturnBreadcrumb(crumbs, back);

  return (
    <div className={styles.topbar} data-has-back-link={canReplaceBack ? 'true' : undefined}>
      {showBreadcrumb && crumbs.length > 0 && (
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
                    <Link
                      to={crumb.to}
                      state={crumb.returnToList ? { returnToList: true } : undefined}
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span aria-current={isLast ? 'page' : undefined}>{crumb.label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      )}
    </div>
  );
}

function SidebarContextCard({ user, collapsed }: { user: User; collapsed: boolean }) {
  const { pathname } = useLocation();
  // Trong "Kênh nhà vườn" thẻ ngữ cảnh nói về nhà vườn; ở các khu khác nói về không gian & vai trò (không lặp tên người dùng đã có trên header).
  const isArtisan = inFarmChannel(user, pathname);
  const activeArtisan = isArtisan && user.farm?.status === 'active';
  const artisanWork = useQuery(artisanWorkQueryOptions(user.id, activeArtisan));
  const farm = artisanWork.data?.farm;
  const isBoard = isBoardRole(user.role);

  const thumbUrl = farm?.avatar?.thumb ?? farm?.coverPhoto?.thumb;
  const [thumbFailed, setThumbFailed] = useState<string | null>(null);
  const showThumb = Boolean(thumbUrl) && thumbUrl !== thumbFailed;
  const primaryTitle = isArtisan
    ? (farm?.name ?? user.farm?.name ?? 'Nhà vườn')
    : isBoard
      ? roleLabel[user.role]
      : user.role === 'member'
        ? 'Sổ đặt hoa'
        : 'Giao hàng';
  const eyebrowText = isBoard && user.role !== 'admin' ? roleLabel.admin : null;
  const secondaryText = isArtisan
    ? user.farm?.isOwner
      ? farmRoleLabel.owner
      : farmRoleLabel.staff
    : isBoard
      ? null
      : user.role === 'member'
        ? 'Khách mua'
        : roleLabel[user.role];

  return (
    <div className={styles.sidebarContext}>
      {isArtisan && (
        <span className={styles.sidebarAvatar} aria-hidden="true">
          {showThumb ? (
            <img
              src={thumbUrl!}
              alt=""
              width={36}
              height={36}
              loading="lazy"
              onError={() => setThumbFailed(thumbUrl ?? null)}
            />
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
        {eyebrowText && <span className={styles.sidebarEyebrow}>{eyebrowText}</span>}
        <strong>{primaryTitle}</strong>
        {secondaryText && <span>{secondaryText}</span>}
      </div>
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const { byRoute } = useWorkspaceNavBadges(user);
  const groups = roleLinkGroups(user, pathname);
  const current = currentLink(groups, pathname);
  const [collapsedGroups, setCollapsedGroups] =
    useState<Record<string, boolean>>(readCollapsedGroups);
  const [moreBelow, setMoreBelow] = useState(false);
  const [collapsedTip, setCollapsedTip] = useState<{
    label: string;
    count?: number;
    danger?: boolean;
    top: number;
    left: number;
    pathname: string;
  } | null>(null);

  const clearTip = useCallback(() => setCollapsedTip(null), []);

  const toggleGroup = (label: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [label]: !prev[label] };
      try {
        window.localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // Bỏ qua khi trình duyệt chặn storage.
      }
      return next;
    });
  };

  useEffect(() => {
    const panel = sheet.current;
    if (panel?.matches(':popover-open')) panel.hidePopover();
  }, [pathname]);

  useEffect(() => {
    if (!wide) return;
    const el = scrollRef.current;
    if (!el) return;
    const check = () => {
      setMoreBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 8);
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    observer?.observe(el);
    window.addEventListener('resize', check);
    return () => {
      el.removeEventListener('scroll', check);
      observer?.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [wide, collapsed, collapsedGroups, pathname]);

  // Lúc trình duyệt rảnh, tải trước mã các mục trên thanh bên để bấm mục nào cũng mở ngay.
  const destinations = groups
    .flatMap((group) => group.items.flatMap((item) => (item.tabs ?? [item]).map((tab) => tab.to)))
    .join('|');
  useEffect(() => {
    const run = () => destinations.split('|').filter(Boolean).forEach(preloadPath);
    if ('requestIdleCallback' in window) {
      const handle = window.requestIdleCallback(run, { timeout: 4000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = setTimeout(run, 1500);
    return () => clearTimeout(timer);
  }, [destinations]);

  if (groups.every((group) => group.items.length === 0)) return null;

  const renderList = (isCollapsed: boolean, allowGroupCollapse: boolean) =>
    groups.map((group, index) => {
      const groupId = group.label ? `${id}-g${index}` : undefined;
      const containsActive = Boolean(current && group.items.some((i) => i.to === current.to));
      const isGroupCollapsed =
        allowGroupCollapse &&
        !isCollapsed &&
        Boolean(group.label) &&
        Boolean(collapsedGroups[group.label!]) &&
        !containsActive;
      const groupBadge = group.items.reduce<{ count: number; danger: boolean }>(
        (acc, item) => {
          const b = linkBadge(item, byRoute);
          if (!b) return acc;
          return {
            count: acc.count + b.count,
            danger: acc.danger || b.tone === 'danger',
          };
        },
        { count: 0, danger: false },
      );

      return (
        <div key={group.label ?? `group-${index}`} className={styles.navGroup}>
          {group.label &&
            (allowGroupCollapse && !isCollapsed ? (
              <button
                type="button"
                id={groupId}
                className={styles.navGroupToggle}
                aria-expanded={!isGroupCollapsed}
                onClick={() => toggleGroup(group.label!)}
              >
                <span>{group.label}</span>
                <span className={styles.navGroupToggleEnd}>
                  {isGroupCollapsed && groupBadge.count > 0 && (
                    <span
                      className={`${styles.navBadge} ${
                        groupBadge.danger ? styles.navBadgeDanger : ''
                      }`.trim()}
                      aria-hidden="true"
                    >
                      {groupBadge.count > 99 ? '99+' : groupBadge.count}
                    </span>
                  )}
                  <span
                    className={`${styles.navGroupChevron} ${
                      isGroupCollapsed ? styles.navGroupChevronClosed : ''
                    }`.trim()}
                    aria-hidden="true"
                  >
                    <Icon name="chevron" />
                  </span>
                </span>
              </button>
            ) : (
              <span id={groupId} className={isCollapsed ? styles.srOnly : styles.navGroupLabel}>
                {group.label}
              </span>
            ))}
          {(() => {
            const list = (
              <ul className={styles.navGroupList} aria-labelledby={groupId}>
                {group.items.map((item) => {
                  const { to, label, icon } = item;
                  const badge = linkBadge(item, byRoute);
                  const countText = badge ? (badge.count > 99 ? '99+' : String(badge.count)) : null;
                  const showTip = (el: HTMLAnchorElement) => {
                    if (!isCollapsed) return;
                    const rect = el.getBoundingClientRect();
                    setCollapsedTip({
                      label,
                      count: badge?.count,
                      danger: badge?.tone === 'danger',
                      top: rect.top + rect.height / 2,
                      left: rect.right + 10,
                      pathname,
                    });
                  };
                  return (
                    <li key={to}>
                      {/* Mục vẫn được đánh dấu ở mọi trang con và trang chi tiết của nó. */}
                      <Link
                        to={to}
                        aria-current={current?.to === to ? 'page' : undefined}
                        title={
                          isCollapsed ? (countText ? `${label} (${countText})` : label) : undefined
                        }
                        onMouseEnter={(event) => showTip(event.currentTarget)}
                        onMouseLeave={clearTip}
                        onFocus={(event) => showTip(event.currentTarget)}
                        onBlur={clearTip}
                      >
                        <span className={styles.navIcon} aria-hidden="true">
                          <Icon name={icon} />
                        </span>
                        <span className={isCollapsed ? styles.srOnly : styles.navLabel}>
                          {label}
                        </span>
                        {badge && (
                          <>
                            {isCollapsed ? (
                              <span
                                className={`${styles.navBadgeDot} ${
                                  badge.tone === 'danger' ? styles.navBadgeDotDanger : ''
                                }`.trim()}
                                aria-hidden="true"
                              />
                            ) : (
                              <span
                                className={`${styles.navBadge} ${
                                  badge.tone === 'danger' ? styles.navBadgeDanger : ''
                                }`.trim()}
                                aria-hidden="true"
                              >
                                {countText}
                              </span>
                            )}
                            <span className={styles.srOnly}> {badge.label}</span>
                          </>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            );
            if (!allowGroupCollapse || isCollapsed) return list;
            return (
              <div
                className={styles.navGroupCollapse}
                data-collapsed={isGroupCollapsed ? 'true' : undefined}
                inert={isGroupCollapsed || undefined}
              >
                {list}
              </div>
            );
          })()}
        </div>
      );
    });

  if (wide)
    return (
      <nav
        key="sidebar"
        className={`${styles.navigation} ${collapsed ? styles.navigationCollapsed : ''}`.trim()}
        data-theme="dark"
        aria-label="Không gian làm việc"
      >
        <div className={styles.sidebarHead}>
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
          <SidebarContextCard user={user} collapsed={collapsed} />
        </div>
        <div className={styles.sidebarLinksWrap} data-more-below={moreBelow || undefined}>
          <div ref={scrollRef} className={styles.sidebarLinks} onScroll={clearTip}>
            {renderList(collapsed, true)}
          </div>
        </div>
        {collapsed && collapsedTip && collapsedTip.pathname === pathname && (
          <div
            className={styles.navFloatTip}
            style={{ top: collapsedTip.top, left: collapsedTip.left }}
            aria-hidden="true"
          >
            <span>{collapsedTip.label}</span>
            {collapsedTip.count !== undefined && (
              <strong className={collapsedTip.danger ? styles.navFloatTipDanger : undefined}>
                {collapsedTip.count > 99 ? '99+' : collapsedTip.count}
              </strong>
            )}
          </div>
        )}
      </nav>
    );

  const { primary, overflow } = mobileTabNavigation(user, pathname);
  const overflowActive = Boolean(current && overflow.some((item) => item.to === current.to));
  const overflowBadges = overflow
    .map((item) => linkBadge(item, byRoute))
    .filter((b): b is NonNullable<typeof b> => Boolean(b));
  const overflowHasWork = overflowBadges.length > 0;
  const overflowHasDanger = overflowBadges.some((b) => b.tone === 'danger');
  const sheetRole = isBoardRole(user.role)
    ? boardRoleText(user.role)
    : inFarmChannel(user, pathname)
      ? farmContextLabel(user)
      : user.role === 'member'
        ? 'Sổ đặt hoa · Khách mua'
        : roleLabel[user.role];

  // Tách hai cây điều hướng để ngăn đóng không kế thừa hiệu ứng thoát của thanh bên khi xoay máy.
  return (
    <nav key="bottom-bar" className={styles.bottomBar} aria-label="Không gian làm việc">
      <ul className={styles.bottomBarList}>
        {primary.map((item) => {
          const badge = linkBadge(item, byRoute);
          return (
            <li key={item.to}>
              <Link
                to={item.to}
                aria-current={current?.to === item.to ? 'page' : undefined}
                className={styles.bottomTab}
              >
                <span className={styles.bottomTabIcon} aria-hidden="true">
                  <Icon name={item.icon} />
                  {badge && (
                    <span
                      className={`${styles.bottomTabBadge} ${
                        badge.tone === 'danger' ? styles.bottomTabBadgeDanger : ''
                      }`.trim()}
                    >
                      {badge.count > 99 ? '99+' : badge.count}
                    </span>
                  )}
                </span>
                <span className={styles.bottomTabLabel}>{item.shortLabel}</span>
                {badge && <span className={styles.srOnly}> {badge.label}</span>}
              </Link>
            </li>
          );
        })}
        {overflow.length > 0 && (
          <li>
            <button
              type="button"
              className={`${styles.bottomTab} ${overflowActive ? styles.bottomTabActive : ''}`.trim()}
              popoverTarget={id + '-sheet'}
              aria-label="Thêm mục điều hướng"
              aria-description={overflowHasWork ? 'Có mục cần xử lý' : undefined}
            >
              <span className={styles.bottomTabIcon} aria-hidden="true">
                <Icon name="more" />
                {overflowHasWork && (
                  <span
                    className={`${styles.bottomTabDot} ${
                      overflowHasDanger ? styles.bottomTabDotDanger : ''
                    }`.trim()}
                  />
                )}
              </span>
              <span className={styles.bottomTabLabel}>Thêm</span>
            </button>
          </li>
        )}
      </ul>
      {overflow.length > 0 && (
        <div ref={sheet} id={id + '-sheet'} popover="auto" className={styles.sheet}>
          <div className={styles.sheetDarkHead} data-theme="dark">
            <PatternBand tone="dark" />
            <div className={styles.sheetHead}>
              <div className={styles.sheetHeadText}>
                <strong>Tất cả mục · vBloom</strong>
                <span className={styles.sheetRole}>{sheetRole}</span>
              </div>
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
            {renderList(false, false)}
          </div>
        </div>
      )}
    </nav>
  );
}

export function QueryContent<T>({
  query,
  skeleton,
  empty,
  emptyTitle = 'Chưa có dữ liệu',
  emptySize,
  emptyLine,
  next,
  children,
}: {
  query: UseQueryResult<T>;
  skeleton?: ReactNode;
  empty?: (data: T) => boolean;
  emptyTitle?: string;
  /** `page` khi cả trang không có gì. */
  emptySize?: 'block' | 'page';
  /** Khi có, trạng thái rỗng chỉ là một dòng chữ thay vì khung đầy đủ (danh sách nhỏ nằm trong một nhóm). */
  emptyLine?: string;
  next?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  const showPending = useDelayedFlag(query.isPending);
  if (query.isPending) {
    // Giữ chỗ gọn trong ngưỡng 160 ms đầu để chuyển tab/hàng chờ nhanh không lóe vòng xoay hay nút cũ.
    if (!showPending) return <div className={styles.queryHold} aria-busy="true" />;
    return skeleton ?? <Loading label="Đang tải dữ liệu…" />;
  }
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  if (empty?.(query.data)) {
    return emptyLine ? (
      <p className={styles.shortline}>{emptyLine}</p>
    ) : (
      <EmptyState title={emptyTitle} size={emptySize}>
        {next}
      </EmptyState>
    );
  }
  return children(query.data);
}
