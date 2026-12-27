import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { farmRoleLabel, roleHome, roleLabel, type Role, type User } from '../features/auth/api';
import { inboxRoles } from '../features/messaging/api';
import { useNotificationStream } from '../features/notifications/api';
import { NotificationBell } from '../features/notifications/bell';
import { CommandSearch } from '../features/workspace/command-search';
import { consoleTone, farmChannelHome, inFarmChannel } from '../features/workspace/navigation';
import { artisanWorkQueryOptions } from '../features/workspace/work-items';
import { useMinWidth } from '../lib/media-query';
import { useTabStrip } from '../lib/use-active-in-view';
import { Icon } from './icons';
import { InkIllustration, PatternBand } from './ornament';
import { TabIndicator } from './tabs';
import styles from './chrome.module.css';

const navigation: readonly [string, string][] = [
  ['/hoa', 'Hoa'],
  ['/nha-vuon', 'Nhà vườn'],
  ['/trai-nghiem', 'Trải nghiệm'],
  ['/ban-do', 'Bản đồ'],
  ['/lang-hoa', 'Làng Tây Tựu'],
];

const mobileExtraLinks: readonly [string, string][] = [
  ['/tin-tuc', 'Tin làng'],
  ['/tra-cuu', 'Tra cứu lô'],
];

const LOT_CODE_FULL = /^TT-(?:\d{4}-\d{4,}|DEMO-[A-Z0-9-]+-\d{4,})$/;
const LOT_CODE_HINT = /^TT(?:[- ]|$)/i;

type BoardTone = 'moderator' | 'coordinator' | 'finance' | 'admin';

function boardRoleTone(role: Role | undefined): BoardTone | undefined {
  if (role === 'moderator') return 'moderator';
  if (role === 'coordinator') return 'coordinator';
  if (role === 'finance_admin') return 'finance';
  if (role === 'admin' || role === 'super_admin') return 'admin';
  return undefined;
}

/** Trong khu làm việc, logo đưa Ban quản lý về Tổng quan; trang công khai mở từ menu tài khoản. */
const brandHome = (user: User | null | undefined, workspace: boolean) =>
  workspace && user && boardRoleTone(user.role) ? roleHome(user) : '/';

function userInitials(fullName: string): string {
  // Bỏ phần hậu tố vai trò sau dấu "·" (ví dụ "Đỗ Mai Linh · Kiểm duyệt") trước khi lấy chữ cái đầu.
  const baseName = fullName.split('·')[0] ?? fullName;
  const parts = baseName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toLocaleUpperCase('vi-VN');
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toLocaleUpperCase('vi-VN');
  }
  return 'VB';
}

function UserAvatar({
  name,
  src,
  size = 'sm',
}: {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md';
}) {
  const [broken, setBroken] = useState(false);
  const showImage = Boolean(src) && !broken;
  return (
    <span className={`${styles.avatar} ${size === 'md' ? styles.avatarMd : ''}`} aria-hidden="true">
      {showImage ? (
        <img src={src!} alt="" onError={() => setBroken(true)} />
      ) : (
        <span>{userInitials(name)}</span>
      )}
    </span>
  );
}

export function Brand({ onClick, to = '/' }: { onClick?: () => void; to?: string }) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className={styles.brand}
      aria-label={
        to === '/' ? 'vBloom Hoa Tây Tựu, trang chủ' : 'vBloom Hoa Tây Tựu, tổng quan Ban quản lý'
      }
    >
      <span>
        vBloom <small>Hoa Tây Tựu</small>
      </span>
    </Link>
  );
}

function Navigation({
  close,
  includeExtra = false,
}: {
  close?: () => void;
  includeExtra?: boolean;
}) {
  return (
    <>
      {navigation.map(([to, label]) => (
        <NavLink key={to} to={to} onClick={close}>
          {label}
        </NavLink>
      ))}
      {includeExtra &&
        mobileExtraLinks.map(([to, label]) => (
          <NavLink key={to} to={to} onClick={close}>
            {label}
          </NavLink>
        ))}
    </>
  );
}

function DesktopNavigation({ pathname }: { pathname: string }) {
  const { stripRef, indicatorRef } = useTabStrip<HTMLElement>(pathname, { scrollActive: false });
  return (
    <nav ref={stripRef} className={styles.nav} aria-label="Điều hướng chính">
      <Navigation />
      <TabIndicator ref={indicatorRef} className={styles.navIndicator} />
    </nav>
  );
}

/** Tên khu hiện trên header gọn của khu làm việc (kế hoạch giao diện §6.1). */
const workspaceTitle = (user: User | null | undefined, pathname: string) =>
  user?.role === 'shipper'
    ? 'Giao hàng'
    : user?.role === 'member'
      ? inFarmChannel(user, pathname)
        ? 'Kênh nhà vườn'
        : 'Sổ đặt hoa'
      : 'Ban quản lý làng hoa';

/**
 * Nút chuyển không gian của thành viên: có nhà vườn thì vào/ra "Kênh nhà vườn", chưa có thì mời mở
 * nhà vườn. Tài khoản nội bộ không có nút này.
 */
function spaceSwitch(user: User | null | undefined, pathname: string) {
  if (user?.role !== 'member') return null;
  if (!user.farm) return { label: 'Mở nhà vườn', to: '/mo-nha-vuon' };
  if (inFarmChannel(user, pathname)) return { label: 'Về mua hàng', to: '/khach-hang' };
  const farmHome = farmChannelHome(user);
  if (!farmHome) return null;
  return {
    label: 'Kênh nhà vườn',
    to: farmHome,
  };
}

function overviewLabel(user: User): string {
  if (user.role === 'member') return 'Tổng quan mua hàng';
  if (user.role === 'shipper') return 'Bảng giao hàng';
  return 'Không gian quản trị';
}

function AccountLinks({
  user,
  avatarUrl,
  inboxUnread,
  workspace,
  close,
  onLogout,
}: {
  user: User;
  avatarUrl?: string | null;
  inboxUnread: number;
  workspace: boolean;
  close: () => void;
  onLogout: () => void;
}) {
  const { pathname } = useLocation();
  const switchTo = spaceSwitch(user, pathname);
  const showInbox = user.status === 'active' && inboxRoles.some((role) => role === user.role);
  const publicTarget =
    user.farm?.isOwner && user.farm.status === 'active'
      ? `/nha-vuon/${user.farm.slug}`
      : workspace
        ? '/'
        : null;

  return (
    <nav className={styles.accountLinks} aria-label="Tài khoản và công việc">
      <div className={styles.accountWho}>
        <UserAvatar name={user.fullName} src={avatarUrl} size="md" />
        <div className={styles.accountIdentity}>
          <strong>{user.fullName}</strong>
          <span className={styles.accountRole}>
            {user.farm
              ? `${roleLabel[user.role]} · ${user.farm.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff}`
              : roleLabel[user.role]}
          </span>
          <span className={styles.accountEmail}>{user.email}</span>
        </div>
      </div>

      {switchTo && (
        <NavLink to={switchTo.to} end className={styles.accountSwitch} onClick={close}>
          <span className={styles.accountRowMain}>
            <Icon name={inFarmChannel(user, pathname) ? 'shoppingBag' : 'greenhouse'} />
            <span>{switchTo.label}</span>
          </span>
        </NavLink>
      )}

      <NavLink to={roleHome(user)} end onClick={close}>
        <span className={styles.accountRowMain}>
          <Icon name="layoutGrid" />
          <span>{overviewLabel(user)}</span>
        </span>
      </NavLink>

      {user.role === 'member' && (
        <NavLink to="/don-mua" onClick={close}>
          <span className={styles.accountRowMain}>
            <Icon name="receipt" />
            <span>Đơn mua của tôi</span>
          </span>
        </NavLink>
      )}

      {showInbox && (
        <NavLink to="/hop-thu" onClick={close}>
          <span className={styles.accountRowMain}>
            <Icon name="message" />
            <span>Hộp thư</span>
          </span>
          {inboxUnread > 0 && (
            <span className={styles.menuCount}>{inboxUnread > 99 ? '99+' : inboxUnread}</span>
          )}
        </NavLink>
      )}

      <NavLink to="/tai-khoan" onClick={close}>
        <span className={styles.accountRowMain}>
          <Icon name="user" />
          <span>Tài khoản</span>
        </span>
      </NavLink>

      {publicTarget && (
        <NavLink to={publicTarget} end onClick={close}>
          <span className={styles.accountRowMain}>
            <Icon name="eye" />
            <span>Xem trang công khai</span>
          </span>
        </NavLink>
      )}

      <div className={styles.accountDivider} role="separator" />
      <button
        type="button"
        className={styles.logoutButton}
        onClick={() => {
          close();
          onLogout();
        }}
      >
        <span className={styles.accountRowMain}>
          <Icon name="logout" />
          <span>Đăng xuất</span>
        </span>
      </button>
    </nav>
  );
}

function MobileMenu({
  user,
  avatarUrl,
  inboxUnread,
  login,
  workspace,
  authOnly,
  onLogout,
}: {
  user?: User | null;
  avatarUrl?: string | null;
  inboxUnread: number;
  login?: { label: string; to: string } | null;
  workspace: boolean;
  authOnly: boolean;
  onLogout: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => dialog.current?.close();
  return (
    <>
      <button
        type="button"
        className={styles.menuButton}
        aria-label="Menu"
        aria-haspopup="dialog"
        aria-controls="mobile-menu"
        aria-expanded={open}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <span>Menu</span> <Icon name="menu" />
      </button>
      <dialog
        ref={dialog}
        id="mobile-menu"
        onClose={() => setOpen(false)}
        className={styles.mobileMenu}
        aria-label="Menu điều hướng"
        data-theme="dark"
      >
        <PatternBand tone="dark" className={styles.mobileBand} />
        <div className={styles.mobileTop}>
          <Brand onClick={close} to={brandHome(user, workspace)} />
          <button
            type="button"
            className={styles.mobileClose}
            ref={(element) => element?.setAttribute('autofocus', '')}
            aria-label="Đóng menu"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </button>
        </div>

        {!user && login && (
          <div className={styles.mobileAuthActions}>
            <Link to={login.to} className={styles.mobilePrimaryCta} onClick={close}>
              {login.label}
            </Link>
            {!authOnly && (
              <Link to="/dang-ky" className={styles.mobileSecondaryCta} onClick={close}>
                Đăng ký
              </Link>
            )}
          </div>
        )}

        {!workspace &&
          (authOnly ? (
            <div className={styles.mobileNavLinks}>
              <NavLink to="/" end onClick={close}>
                Về trang chủ
              </NavLink>
            </div>
          ) : (
            <nav aria-label="Điều hướng chính">
              <Navigation close={close} includeExtra />
            </nav>
          ))}

        {user && (
          <AccountLinks
            user={user}
            avatarUrl={avatarUrl}
            inboxUnread={inboxUnread}
            workspace={workspace}
            close={close}
            onLogout={onLogout}
          />
        )}

        {!workspace && (
          <div className={styles.mobileIllust} aria-hidden="true">
            <InkIllustration name="bicycle" size={88} />
          </div>
        )}
      </dialog>
    </>
  );
}

interface SearchSuggestion {
  id: string;
  kind: 'lot' | 'flower' | 'link';
  label: string;
  hint: string;
  to?: string;
}

function HeaderLookup() {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [error, setError] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const input = useRef<HTMLInputElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(false);
  const listId = useId();

  const trimmed = value.trim();
  const normalizedLot = trimmed.toUpperCase().replace(/\s+/g, '-');
  const looksLikeLot = Boolean(trimmed) && LOT_CODE_HINT.test(trimmed);
  const validLot = LOT_CODE_FULL.test(normalizedLot);

  const suggestions: SearchSuggestion[] = [];
  if (looksLikeLot) {
    suggestions.push({
      id: 'lot',
      kind: 'lot',
      label: `Tra cứu lô ${normalizedLot}`,
      hint: validLot ? 'Mở nhật ký lô' : 'Mã có dạng TT-2611-0001',
    });
    suggestions.push({
      id: 'flower',
      kind: 'flower',
      label: `Tìm hoa “${trimmed}”`,
      hint: 'Danh mục hoa',
    });
  } else if (trimmed) {
    suggestions.push({
      id: 'flower',
      kind: 'flower',
      label: `Tìm hoa “${trimmed}”`,
      hint: 'Danh mục hoa',
    });
    suggestions.push({
      id: 'trace-page',
      kind: 'link',
      label: 'Tra cứu lô hoa bằng mã tem',
      hint: 'Mã TT-…',
      to: '/tra-cuu',
    });
  } else {
    suggestions.push({
      id: 'catalog',
      kind: 'link',
      label: 'Xem tất cả hoa Tây Tựu',
      hint: 'Danh mục hoa',
      to: '/hoa',
    });
    suggestions.push({
      id: 'trace-page',
      kind: 'link',
      label: 'Tra cứu lô hoa (mã TT-…)',
      hint: 'Nhật ký & QR',
      to: '/tra-cuu',
    });
  }

  const safeIndex = Math.min(activeIndex, Math.max(0, suggestions.length - 1));

  function close(restore: boolean) {
    setOpen(false);
    setError(false);
    restoreFocus.current = restore;
  }

  function handleTriggerClick(button: HTMLButtonElement) {
    // Trên trang danh mục /hoa đã có ô tìm riêng: đưa tiêu điểm vào ô đó thay vì mở ô thứ hai.
    if (pathname === '/hoa') {
      const pageSearch =
        document.getElementById('catalog-search') ??
        document.querySelector<HTMLInputElement>('main input[type="search"]');
      if (pageSearch instanceof HTMLInputElement) {
        pageSearch.focus({ preventScroll: true });
        pageSearch.scrollIntoView({
          block: 'center',
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
        });
        return;
      }
    }
    trigger.current = button;
    setError(false);
    setActiveIndex(0);
    setOpen(true);
  }

  function runSuggestion(suggestion: SearchSuggestion) {
    if (suggestion.kind === 'lot') {
      if (!validLot) {
        setError(true);
        input.current?.focus();
        return;
      }
      close(false);
      void navigate('/lo/' + encodeURIComponent(normalizedLot));
      return;
    }
    if (suggestion.kind === 'flower') {
      close(false);
      void navigate(trimmed ? '/hoa?tim=' + encodeURIComponent(trimmed) : '/hoa');
      return;
    }
    if (suggestion.to) {
      close(false);
      void navigate(suggestion.to);
    }
  }

  useEffect(() => {
    if (!open) {
      if (restoreFocus.current) trigger.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
      return;
    }
    input.current?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !tools.current?.contains(event.target)) close(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className={styles.lookupTools} ref={tools} data-open={open || undefined}>
      <button
        type="button"
        className={styles.searchTrigger}
        aria-label="Tìm hoa, mã lô"
        aria-description="Mở ô tìm kiếm hoa hoặc tra cứu mã lô"
        aria-controls="header-lookup"
        aria-expanded={open}
        onClick={(e) => handleTriggerClick(e.currentTarget)}
      >
        <Icon name="search" />
        <span className={styles.searchTriggerText}>
          Tìm hoa, mã lô<span aria-hidden="true">…</span>
        </span>
      </button>

      <form
        id="header-lookup"
        role="search"
        className={styles.lookup}
        inert={!open}
        onSubmit={(e) => {
          e.preventDefault();
          const chosen = suggestions[safeIndex];
          if (chosen) {
            runSuggestion(chosen);
            return;
          }
          close(false);
          void navigate(trimmed ? '/hoa?tim=' + encodeURIComponent(trimmed) : '/hoa');
        }}
      >
        <Icon name={looksLikeLot ? 'stamp' : 'search'} />
        <input
          ref={input}
          id="header-search-input"
          aria-label="Tìm hoa, mã lô"
          aria-description="Nhập tên hoa để tìm hoặc nhập mã lô dạng TT-2611-0001"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={
            open && suggestions[safeIndex] ? `${listId}-${suggestions[safeIndex]!.id}` : undefined
          }
          maxLength={100}
          autoComplete="off"
          value={value}
          onChange={(e) => {
            setError(false);
            setActiveIndex(0);
            setValue(e.target.value);
          }}
          onKeyDown={(e) => {
            if (!suggestions.length) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((idx) => (idx + 1) % suggestions.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((idx) => (idx - 1 + suggestions.length) % suggestions.length);
            }
          }}
          placeholder="Tìm hoa hoặc mã lô (TT-2611-0001)…"
          aria-invalid={error}
          aria-describedby={error ? 'lot-error' : undefined}
        />
        {error && (
          <small id="lot-error" role="alert">
            Mã có dạng TT-2611-0001.
          </small>
        )}
        <button type="submit" className={styles.lookupSubmit}>
          {looksLikeLot ? 'Mở lô' : 'Tìm'}
        </button>
        <button
          type="button"
          aria-label="Đóng tìm kiếm"
          className={styles.iconBtn}
          onClick={() => close(true)}
        >
          <Icon name="close" />
        </button>

        {open && (
          <ul
            id={listId}
            role="listbox"
            aria-label="Gợi ý tìm kiếm"
            className={styles.lookupSuggestions}
          >
            {suggestions.map((item, idx) => (
              <li
                key={item.id}
                id={`${listId}-${item.id}`}
                role="option"
                aria-selected={idx === safeIndex}
                className={idx === safeIndex ? styles.suggestionActive : styles.suggestionItem}
              >
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runSuggestion(item)}
                >
                  <Icon name={item.kind === 'flower' ? 'search' : 'stamp'} />
                  <span className={styles.suggestionLabel}>{item.label}</span>
                  <span className={styles.suggestionHint}>{item.hint}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>
    </div>
  );
}

/**
 * Header cố định ở mọi trang (TK-29). Trên trang có ảnh mở đầu (`overHero`) nó trong suốt, chữ sáng; khi
 * cuộn qua khoảng 24 px (`scrolled`, từ IntersectionObserver ở khung trang) nó chuyển sang nền đặc và
 * thu gọn. Chiều cao hiện tại nằm ở biến `--header-h` (xem style.css) cho mọi thứ cần bám dưới header.
 */
export function SiteHeader({
  user,
  onLogout,
  inboxUnread = 0,
  cartCount = 0,
  overHero = false,
  scrolled = false,
  hideLogin = false,
  hideCart = false,
  workspace = false,
  authOnly = false,
  authAction,
}: {
  user?: User | null;
  inboxUnread?: number;
  cartCount?: number;
  onLogout: () => void;
  overHero?: boolean;
  scrolled?: boolean;
  hideLogin?: boolean;
  hideCart?: boolean;
  /** Header gọn của khu làm việc: không có điều hướng công khai. */
  workspace?: boolean;
  /** Header tối giản cho trang đăng nhập/đăng ký (§5.7): ẩn menu chính, chỉ giữ logo và quay lại trang chủ. */
  authOnly?: boolean;
  authAction?: { label: string; to: string } | null;
}) {
  const wide = useMinWidth(1000);
  const transparent = overHero && !scrolled;
  const { pathname, search, hash } = useLocation();
  useNotificationStream(user?.id);

  const isActiveFarmOwner =
    user?.role === 'member' && Boolean(user.farm?.isOwner) && user.farm?.status === 'active';
  const artisanWork = useQuery(artisanWorkQueryOptions(user?.id, isActiveFarmOwner));
  const avatarUrl = isActiveFarmOwner
    ? (artisanWork.data?.farm?.avatar?.thumb ?? artisanWork.data?.farm?.coverPhoto?.thumb ?? null)
    : null;

  const switchTo = spaceSwitch(user, pathname);
  const roleTone = workspace ? boardRoleTone(user?.role) : undefined;
  const showInbox =
    Boolean(user) &&
    !authOnly &&
    user!.status === 'active' &&
    inboxRoles.some((role) => role === user!.role);
  const guestAction =
    authAction !== undefined
      ? authAction
      : hideLogin
        ? null
        : {
            label: 'Đăng nhập',
            to: `/dang-nhap?tu=${encodeURIComponent(pathname + search + hash)}`,
          };

  const accountMenu = useRef<HTMLDivElement>(null);
  const [accountOpen, setAccountOpen] = useState(false);

  // Rung nhẹ huy hiệu giỏ hàng mỗi khi số sản phẩm tăng lên.
  const prevCartCount = useRef(cartCount);
  const [cartBump, setCartBump] = useState(false);
  useEffect(() => {
    if (cartCount > prevCartCount.current) {
      setCartBump(true);
      const timer = setTimeout(() => setCartBump(false), 260);
      prevCartCount.current = cartCount;
      return () => clearTimeout(timer);
    }
    prevCartCount.current = cartCount;
    return undefined;
  }, [cartCount]);

  return (
    <>
      <header
        className={`${styles.header} ${transparent ? styles.transparent : ''} ${workspace ? styles.workspaceHeader : ''} ${authOnly ? styles.authHeader : ''} `.trim()}
        data-theme={transparent ? 'dark' : undefined}
        data-compact={scrolled || undefined}
        data-role-tone={roleTone}
        data-console={workspace ? consoleTone(user, pathname) : undefined}
      >
        <div className={styles.headerInner}>
          <div className={styles.headerStart}>
            <Brand to={brandHome(user, workspace)} />
            {workspace ? (
              <div className={styles.workspaceIdentity}>
                <span className={styles.workspaceName}>{workspaceTitle(user, pathname)}</span>
                {roleTone && user && (
                  <span className={styles.roleChip} data-role-tone={roleTone}>
                    {roleLabel[user.role]}
                  </span>
                )}
              </div>
            ) : !authOnly ? (
              <DesktopNavigation pathname={pathname} />
            ) : null}
          </div>

          <div className={styles.headerCenter}>
            {workspace && user && wide && <CommandSearch user={user} />}
            {!workspace && !authOnly && <HeaderLookup key={pathname + search + hash} />}
          </div>

          <div className={styles.headerTools}>
            {authOnly && (
              <Link to="/" className={styles.authBackLink}>
                Về trang chủ
              </Link>
            )}
            {workspace && switchTo && !authOnly && (
              <Link to={switchTo.to} className={styles.workspaceSwitch}>
                <Icon name={inFarmChannel(user, pathname) ? 'shoppingBag' : 'greenhouse'} />
                <span>{switchTo.label}</span>
              </Link>
            )}
            {!hideCart && !authOnly && (!user || user.role === 'member') && (
              <Link
                to="/gio-hang"
                className={styles.iconBtn}
                data-bump={cartBump || undefined}
                aria-label={cartCount ? `Giỏ hàng, ${cartCount} sản phẩm` : 'Giỏ hàng'}
              >
                <Icon name="shoppingBag" />
                {cartCount > 0 && (
                  <small className={styles.headerBadge} aria-hidden="true">
                    {cartCount > 99 ? '99+' : cartCount}
                  </small>
                )}
              </Link>
            )}
            {showInbox && (
              <Link
                to="/hop-thu"
                className={styles.iconBtn}
                aria-label={inboxUnread > 0 ? `Hộp thư, ${inboxUnread} chưa đọc` : 'Hộp thư'}
              >
                <Icon name="message" />
                {inboxUnread > 0 && (
                  <small className={styles.headerBadgeUrgent} aria-hidden="true">
                    {inboxUnread > 99 ? '99+' : inboxUnread}
                  </small>
                )}
              </Link>
            )}
            {user && !authOnly && <NotificationBell userId={user.id} />}
            <MobileMenu
              user={user}
              avatarUrl={avatarUrl}
              inboxUnread={inboxUnread}
              login={guestAction}
              workspace={workspace}
              authOnly={authOnly}
              onLogout={onLogout}
            />
            {(user || guestAction) && (
              <div className={styles.session}>
                {user ? (
                  <>
                    <button
                      type="button"
                      className={styles.avatarButton}
                      popoverTarget="account-menu"
                      aria-controls="account-menu"
                      aria-expanded={accountOpen}
                      aria-label={
                        avatarUrl
                          ? `Tài khoản: ${user.fullName}`
                          : `Tài khoản ${userInitials(user.fullName)} · ${user.fullName}`
                      }
                    >
                      <UserAvatar name={user.fullName} src={avatarUrl} />
                    </button>
                    <div
                      ref={accountMenu}
                      id="account-menu"
                      popover="auto"
                      className={styles.accountMenu}
                      onToggle={(event) => setAccountOpen(event.newState === 'open')}
                    >
                      <AccountLinks
                        user={user}
                        avatarUrl={avatarUrl}
                        inboxUnread={inboxUnread}
                        workspace={workspace}
                        close={() => accountMenu.current?.hidePopover()}
                        onLogout={onLogout}
                      />
                    </div>
                  </>
                ) : (
                  guestAction && <Link to={guestAction.to}>{guestAction.label}</Link>
                )}
              </div>
            )}
          </div>
        </div>
      </header>
      {/* Header cố định không chiếm chỗ; khoảng trống giữ nguyên chiều cao đầy đủ nên thu gọn không làm trang nhảy. */}
      {!overHero && <div className={styles.spacer} aria-hidden="true" />}
    </>
  );
}

export function SiteFooter({ variant = 'full' }: { variant?: 'full' | 'slim' }) {
  const year = new Date().getFullYear();

  if (variant === 'slim') {
    return (
      <footer className={styles.footerCompact}>
        <div className={styles.footerCompactInner}>
          <span>© {year} Ban quản lý làng hoa Tây Tựu · vBloom</span>
          <div className={styles.footerCompactLinks}>
            <Link to="/hoa">Hoa</Link>
            <Link to="/trai-nghiem">Trải nghiệm</Link>
            <Link to="/gia-hoa">Bảng giá sỉ</Link>
            <Link to="/ban-do">Bản đồ</Link>
            <Link to="/nguon-anh">Nguồn ảnh &amp; giấy phép</Link>
          </div>
        </div>
      </footer>
    );
  }
  return (
    <footer className={styles.footer} data-theme="dark">
      <PatternBand tone="dark" className={styles.footerBand} />
      <div className={styles.footerInner}>
        <div className={styles.footerBrand}>
          <Brand />
          <p className={styles.footerTagline}>
            Tinh hoa làng nghề,
            <br />
            muôn phương lan tỏa
          </p>
        </div>
        <div className={styles.footerCol}>
          <h2>Khám phá</h2>
          <ul>
            <li>
              <Link to="/hoa">Hoa Tây Tựu</Link>
            </li>
            <li>
              <Link to="/nha-vuon">Nhà vườn</Link>
            </li>
            <li>
              <Link to="/trai-nghiem">Trải nghiệm &amp; workshop</Link>
            </li>
            <li>
              <Link to="/ban-do">Bản đồ làng hoa</Link>
            </li>
            <li>
              <Link to="/tra-cuu">Tra cứu lô hoa</Link>
            </li>
          </ul>
        </div>
        <div className={styles.footerCol}>
          <h2>Làng hoa</h2>
          <ul>
            <li>
              <Link to="/lang-hoa">Về Tây Tựu</Link>
            </li>
            <li>
              <Link to="/tin-tuc">Tin làng</Link>
            </li>
            <li>
              <Link to="/gia-hoa">Bảng giá hoa sỉ</Link>
            </li>
          </ul>
        </div>
        <div className={styles.footerCol}>
          <h2>Đến Tây Tựu</h2>
          <p>Phường Tây Tựu, Thành phố Hà Nội</p>
          <a
            href="https://www.google.com/maps/dir/?api=1&destination=21.0694,105.7393"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.footerDirections}
          >
            Chỉ đường đến Tây Tựu
          </a>
        </div>
      </div>
      <div className={styles.footerBottom}>
        <div className={styles.footerBottomInner}>
          <div className={styles.footerBottomLeft}>
            <InkIllustration name="bicycle" size={48} className={styles.footerIllust} />
            <small>© {year} Ban quản lý làng hoa Tây Tựu · vBloom</small>
          </div>
          <nav className={styles.footerBottomLinks} aria-label="Ghi công và giấy phép">
            <Link to="/nguon-anh">Nguồn ảnh &amp; giấy phép</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
