import { useMinWidth } from '../lib/media-query';
import { WorkspaceTools } from '../features/workspace/workspace-tools';
import { inboxRoles } from '../features/messaging/api';
import { useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { roleHome, roleLabel, type User } from '../features/auth/api';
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
const workspaceTitle = (role?: User['role']) =>
  role === 'shipper'
    ? 'Giao hàng'
    : role === 'buyer'
      ? 'Sổ đặt hoa'
      : role === 'artisan' || role === 'artisan_staff'
        ? 'Vườn của tôi'
        : 'Ban quản lý làng hoa';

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
  return (
    <nav className={styles.accountLinks} aria-label="Tài khoản và công việc">
      <p className={styles.accountWho}>
        <strong>{user.fullName}</strong>
        <span>{roleLabel[user.role]}</span>
      </p>
      <NavLink to={roleHome(user)} end onClick={close}>
        <span>Không gian của tôi</span>
      </NavLink>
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

function HeaderSearchPopover() {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  return (
    <div className={styles.toolPopoverWrap}>
      <button
        type="button"
        className={styles.iconTool}
        popoverTarget="header-search-popover"
        aria-label="Mở tìm kiếm nhanh hoa"
      >
        <Icon name="search" />
      </button>
      <div
        ref={popoverRef}
        id="header-search-popover"
        popover="auto"
        className={styles.toolPopover}
      >
        <form
          role="search"
          className={styles.popoverForm}
          onSubmit={(event) => {
            event.preventDefault();
            const q = query.trim();
            popoverRef.current?.hidePopover();
            void navigate(q ? `/hoa?tim=${encodeURIComponent(q)}` : '/hoa');
          }}
        >
          <label htmlFor="header-search-input">Tìm nhanh hoa Tây Tựu</label>
          <div className={styles.popoverRow}>
            <input
              id="header-search-input"
              type="search"
              maxLength={100}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cúc vàng, hoa ly, đồng tiền…"
            />
            <button type="submit" className={styles.popoverSubmit}>
              Tìm
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function HeaderLotPopover() {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  return (
    <div className={styles.toolPopoverWrap}>
      <button
        type="button"
        className={styles.stampButton}
        popoverTarget="header-lot-popover"
        aria-label="Tra cứu lô"
      >
        <Icon name="stamp" />
        <span className={styles.stampLabel}>Tra cứu lô</span>
      </button>
      <div ref={popoverRef} id="header-lot-popover" popover="auto" className={styles.toolPopover}>
        <form
          className={styles.popoverForm}
          onSubmit={(event) => {
            event.preventDefault();
            const clean = code.trim().toUpperCase();
            if (!/^TT-(?:\d{4}-\d{4,}|DEMO-[A-Z0-9-]+-\d{4,})$/.test(clean)) {
              setError('Mã có dạng TT-2611-0001.');
              return;
            }
            setError('');
            popoverRef.current?.hidePopover();
            void navigate(`/lo/${encodeURIComponent(clean)}`);
          }}
        >
          <label htmlFor="header-lot-input">Nhập mã tem lô</label>
          <div className={styles.popoverRow}>
            <input
              id="header-lot-input"
              type="text"
              maxLength={40}
              autoCapitalize="characters"
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                if (error) setError('');
              }}
              placeholder="TT-2611-0001"
              aria-invalid={Boolean(error)}
            />
            <button type="submit" className={styles.popoverSubmit}>
              Mở lô
            </button>
          </div>
          {error && (
            <small role="alert" className={styles.popoverError}>
              {error}
            </small>
          )}
          <p className={styles.popoverHint}>
            Quét mã QR trên tem bó hoa bằng camera điện thoại, hoặc{' '}
            <Link to="/tra-cuu" onClick={() => popoverRef.current?.hidePopover()}>
              mở trang tra cứu
            </Link>
            .
          </p>
        </form>
      </div>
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
            <span className={styles.workspaceName}>{workspaceTitle(user?.role)}</span>
          ) : authOnly ? (
            <span aria-hidden="true" />
          ) : (
            <nav className={styles.nav} aria-label="Điều hướng chính">
              <Navigation />
            </nav>
          )}
          <div className={styles.headerTools}>
            {workspace && user && wide && <WorkspaceTools user={user} inboxUnread={inboxUnread} />}
            {!workspace && !authOnly && (
              <>
                <HeaderSearchPopover />
                <HeaderLotPopover />
              </>
            )}
            {authOnly && (
              <Link to="/" className={styles.authBackLink}>
                Về trang chủ
              </Link>
            )}
            {!hideCart && !authOnly && (!user || user.role === 'buyer') && (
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

/** Ảnh trong bộ demo trộn ảnh AI và ảnh có giấy phép, nên ghi chung một lần ở chân trang. */
function DemoNotice({ badge }: { badge: string | undefined }) {
  return (
    <span className={styles.demoNotice}>
      <small className={badge}>Dữ liệu demo</small>
      <small>
        Ảnh minh họa AI hoặc ảnh có giấy phép · <Link to="/nguon-anh">xem nguồn</Link>
      </small>
    </span>
  );
}

export function SiteFooter({
  demo,
  variant = 'full',
}: {
  demo?: boolean;
  variant?: 'full' | 'slim' | 'minimal';
}) {
  if (variant === 'minimal') {
    return (
      <footer className={styles.footerCompact}>
        <div className={styles.footerCompactInner}>
          <span>vBloom · Ban quản lý làng hoa Tây Tựu</span>
          {demo && <DemoNotice badge={styles.demoLight} />}
        </div>
      </footer>
    );
  }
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
            {demo && <DemoNotice badge={styles.demoLight} />}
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
          <h2>
            Liên hệ BQL <small className={styles.demoNote}>Dữ liệu minh họa</small>
          </h2>
          <p>Phường Tây Tựu, Thành phố Hà Nội</p>
          <p>
            Điện thoại:{' '}
            <a href="tel:02438360000" className={styles.footerInlineLink}>
              024 3836 0000
            </a>{' '}
            <span>(số minh họa)</span>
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
          {demo && <DemoNotice badge={styles.demo} />}
        </div>
      </div>
    </footer>
  );
}
