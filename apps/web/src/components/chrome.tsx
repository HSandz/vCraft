import { useMinWidth } from '../lib/media-query';
import { WorkspaceTools } from '../features/workspace/workspace-tools';
import { inboxRoles } from '../features/messaging/api';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { farmRoleLabel, roleHome, roleLabel, type User } from '../features/auth/api';
import { isFarmPath } from '../features/workspace/navigation';
import { useNotificationStream } from '../features/notifications/api';
import { NotificationBell } from '../features/notifications/bell';
import { Icon } from './icons';
import { InkIllustration, PatternBand } from './ornament';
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

export function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      to="/"
      onClick={onClick}
      className={styles.brand}
      aria-label="vBloom Hoa Tây Tựu, trang chủ"
    >
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle
          cx="32"
          cy="32"
          r="29"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="2 2"
        />
        <circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" />
        <path
          d="M20 36q12-28 24 0M20 29q12 24 24 0M32 16v32"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <circle cx="32" cy="32" r="3" fill="currentColor" />
      </svg>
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

/** Tên khu hiện trên header gọn của khu làm việc (kế hoạch giao diện §6.1). */
const workspaceTitle = (user: User | null | undefined, pathname: string) =>
  user?.role === 'shipper'
    ? 'Giao hàng'
    : user?.role === 'member'
      ? user.farm && isFarmPath(pathname)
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
  if (isFarmPath(pathname)) return { label: 'Về mua hàng', to: '/khach-hang' };
  return {
    label: 'Kênh nhà vườn',
    to: user.farm.status === 'active' ? '/quan-ly' : '/quan-ly/ho-so',
  };
}

function AccountLinks({
  user,
  inboxUnread,
  workspace,
  close,
  onLogout,
}: {
  user: User;
  inboxUnread: number;
  workspace: boolean;
  close: () => void;
  onLogout: () => void;
}) {
  const { pathname } = useLocation();
  const switchTo = spaceSwitch(user, pathname);
  return (
    <nav className={styles.accountLinks} aria-label="Tài khoản và công việc">
      <p className={styles.accountWho}>
        <strong>{user.fullName}</strong>
        <span>
          {user.farm
            ? `${roleLabel[user.role]} · ${user.farm.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff}`
            : roleLabel[user.role]}
        </span>
      </p>
      <NavLink to={roleHome(user)} end onClick={close}>
        <span>{user.role === 'member' ? 'Mua hàng' : 'Không gian của tôi'}</span>
      </NavLink>
      {switchTo && (
        <NavLink to={switchTo.to} end onClick={close}>
          <span>{switchTo.label}</span>
        </NavLink>
      )}
      {user.status === 'active' && inboxRoles.some((role) => role === user.role) && (
        <NavLink to="/hop-thu" onClick={close}>
          <span>Hộp thư{inboxUnread > 0 ? ` (${inboxUnread} chưa đọc)` : ''}</span>
        </NavLink>
      )}
      <NavLink to="/tai-khoan" onClick={close}>
        <span>Tài khoản</span>
      </NavLink>
      {workspace && (
        <NavLink to="/" end onClick={close}>
          <span>Xem trang công khai</span>
        </NavLink>
      )}
      <button
        type="button"
        onClick={() => {
          close();
          onLogout();
        }}
      >
        Đăng xuất
      </button>
    </nav>
  );
}

function MobileMenu({
  user,
  inboxUnread,
  login,
  workspace,
  authOnly,
  onLogout,
}: {
  user?: User | null;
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
          <Brand onClick={close} />
          <button
            type="button"
            ref={(element) => element?.setAttribute('autofocus', '')}
            aria-label="Đóng menu"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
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
        {user ? (
          <AccountLinks
            user={user}
            inboxUnread={inboxUnread}
            workspace={workspace}
            close={close}
            onLogout={onLogout}
          />
        ) : (
          login && (
            <Link to={login.to} className={styles.mobileLogin} onClick={close}>
              {login.label}
            </Link>
          )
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

type SearchMode = 'search' | 'lot';

function HeaderLookup() {
  const [mode, setMode] = useState<SearchMode | null>(null);
  const [query, setQuery] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState(false);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(false);
  const lot = mode === 'lot';

  function close(restore: boolean) {
    setMode(null);
    setError(false);
    restoreFocus.current = restore;
  }
  function open(kind: SearchMode, button: HTMLButtonElement) {
    trigger.current = button;
    setError(false);
    setMode(kind === mode ? null : kind);
  }
  useEffect(() => {
    if (!mode) {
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
  }, [mode]);
  return (
    <div className={styles.lookupTools} ref={tools} data-open={mode || undefined}>
      <button
        type="button"
        className={styles.iconTool}
        aria-label="Mở tìm kiếm nhanh hoa"
        aria-controls="header-lookup"
        aria-expanded={mode === 'search'}
        onClick={(e) => open('search', e.currentTarget)}
      >
        <Icon name="search" />
      </button>
      <button
        type="button"
        className={styles.stampButton}
        aria-label="Tra cứu lô"
        aria-controls="header-lookup"
        aria-expanded={lot}
        onClick={(e) => open('lot', e.currentTarget)}
      >
        <Icon name="stamp" />
        <span className={styles.stampLabel}>Tra cứu lô</span>
      </button>
      <form
        id="header-lookup"
        role="search"
        className={styles.lookup}
        inert={!mode}
        onSubmit={(e) => {
          e.preventDefault();
          const clean = code.trim().toUpperCase();
          if (lot && !/^TT-(?:\d{4}-\d{4,}|DEMO-[A-Z0-9-]+-\d{4,})$/.test(clean)) {
            setError(true);
            input.current?.focus();
            return;
          }
          close(true);
          const q = query.trim();
          void navigate(
            lot
              ? '/lo/' + encodeURIComponent(clean)
              : q
                ? '/hoa?tim=' + encodeURIComponent(q)
                : '/hoa',
          );
        }}
      >
        <Icon name={lot ? 'stamp' : 'search'} />
        <input
          ref={input}
          id={lot ? 'header-lot-input' : 'header-search-input'}
          aria-label={lot ? 'Nhập mã tem lô' : 'Tìm nhanh hoa Tây Tựu'}
          type={lot ? 'text' : 'search'}
          maxLength={lot ? 40 : 100}
          autoCapitalize={lot ? 'characters' : 'off'}
          autoComplete="off"
          value={lot ? code : query}
          onChange={(e) => {
            setError(false);
            if (lot) setCode(e.target.value);
            else setQuery(e.target.value);
          }}
          placeholder={lot ? 'TT-2611-0001' : 'Tìm hoa Tây Tựu…'}
          aria-invalid={error}
          aria-describedby={error ? 'lot-error' : undefined}
        />
        {error && (
          <small id="lot-error" role="alert">
            Mã có dạng TT-2611-0001.
          </small>
        )}
        {lot && (
          <Link to="/tra-cuu" aria-label="Mở trang tra cứu" onClick={() => close(false)}>
            Tra cứu
          </Link>
        )}
        <button type="submit" className={styles.lookupSubmit}>
          {lot ? 'Mở lô' : 'Tìm'}
        </button>
        <button
          type="button"
          aria-label="Đóng tìm kiếm"
          className={styles.iconTool}
          onClick={() => close(true)}
        >
          <Icon name="close" />
        </button>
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
  const switchTo = spaceSwitch(user, pathname);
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
  return (
    <>
      <header
        className={`${styles.header} ${transparent ? styles.transparent : ''} ${workspace ? styles.workspaceHeader : ''} ${authOnly ? styles.authHeader : ''}`.trim()}
        data-theme={transparent ? 'dark' : undefined}
        data-compact={scrolled || undefined}
      >
        <div className={styles.headerInner}>
          <Brand />
          {workspace ? (
            <span className={styles.workspaceName}>{workspaceTitle(user, pathname)}</span>
          ) : authOnly ? (
            <span aria-hidden="true" />
          ) : (
            <nav className={styles.nav} aria-label="Điều hướng chính">
              <Navigation />
            </nav>
          )}
          <div className={styles.headerTools}>
            {workspace && user && wide && <WorkspaceTools user={user} inboxUnread={inboxUnread} />}
            {!workspace && !authOnly && <HeaderLookup key={pathname + search + hash} />}
            {authOnly && (
              <Link to="/" className={styles.authBackLink}>
                Về trang chủ
              </Link>
            )}
            {switchTo && !authOnly && (
              <Link to={switchTo.to} className={styles.switchLink}>
                {switchTo.label}
              </Link>
            )}
            {!hideCart && !authOnly && (!user || user.role === 'member') && (
              <Link
                to="/gio-hang"
                className={styles.cartLink}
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
            {user && !authOnly && <NotificationBell userId={user.id} />}
            <MobileMenu
              user={user}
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
                      className={styles.accountButton}
                      popoverTarget="account-menu"
                      aria-controls="account-menu"
                      aria-expanded={accountOpen}
                    >
                      <span>{user.fullName}</span>
                      <Icon name="chevron" />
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

export function SiteFooter({
  demo,
  variant = 'full',
}: {
  demo?: boolean;
  variant?: 'full' | 'slim';
}) {
  if (variant === 'slim') {
    return (
      <footer className={styles.footerCompact}>
        <div className={styles.footerCompactInner}>
          <span>Ban quản lý làng hoa Tây Tựu · vBloom</span>
          <div className={styles.footerCompactLinks}>
            <Link to="/hoa">Hoa</Link>
            <Link to="/trai-nghiem">Trải nghiệm</Link>
            <Link to="/gia-hoa">Bảng giá sỉ</Link>
            <Link to="/ban-do">Bản đồ</Link>
            <Link to="/nguon-anh">Nguồn ảnh &amp; giấy phép</Link>
            {demo && <small className={styles.demoLight}>Dữ liệu demo</small>}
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
            <li>
              <Link to="/nguon-anh">Nguồn ảnh &amp; giấy phép</Link>
            </li>
          </ul>
        </div>
        <div className={styles.footerCol}>
          <h2>Liên hệ BQL</h2>
          <p>Phường Tây Tựu, Thành phố Hà Nội</p>
          <p>
            Điện thoại:{' '}
            <a href="tel:02438360000" className={styles.footerInlineLink}>
              024 3836 0000
            </a>{' '}
            {demo && <span>(số demo)</span>}
          </p>
          <p>Giờ làm việc: 07:30 – 17:00 (Thứ 2 – Thứ 7)</p>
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
            <small>Ban quản lý làng hoa Tây Tựu · vBloom</small>
          </div>
          {demo && <small className={styles.demo}>Dữ liệu demo</small>}
        </div>
      </div>
    </footer>
  );
}
