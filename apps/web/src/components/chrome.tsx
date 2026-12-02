import { inboxRoles } from '../features/messaging/api';
import { useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { roleHome, roleLabel, type User, WORKSPACE_ONLY_ROLES } from '../features/auth/api';
import { useNotificationStream } from '../features/notifications/api';
import { NotificationBell } from '../features/notifications/bell';
import { Icon } from './icons';
import styles from './chrome.module.css';
import { BrandImage } from './brand-image';

const navigation = [
  ['/hoa', 'Khám phá hoa'],
  ['/nha-vuon', 'Nhà vườn'],
  ['/ban-do', 'Bản đồ'],
  ['/tin-tuc', 'Chuyện làng hoa'],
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
function Navigation({ close }: { close?: () => void }) {
  return navigation.map(([to, label]) => (
    <NavLink key={to} to={to!} onClick={close}>
      {label}
    </NavLink>
  ));
}

/** Ban quản lý và người giao hàng dùng header gọn ở khu làm việc, không có điều hướng công khai. */
export const usesWorkspaceHeader = (user?: User | null) =>
  Boolean(user && WORKSPACE_ONLY_ROLES.includes(user.role));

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
  onLogout,
}: {
  user?: User | null;
  inboxUnread: number;
  login?: { label: string; to: string } | null;
  workspace: boolean;
  onLogout: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => dialog.current?.close();
  return (
    <>
      <button
        className={styles.menuButton}
        aria-haspopup="dialog"
        aria-controls="mobile-menu"
        aria-expanded={open}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        Menu <Icon name="menu" />
      </button>
      <dialog
        ref={dialog}
        id="mobile-menu"
        onClose={() => setOpen(false)}
        className={styles.mobileMenu}
        aria-label="Menu điều hướng"
        data-theme="dark"
      >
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
        {!workspace && (
          <nav aria-label="Điều hướng chính">
            <Navigation close={close} />
          </nav>
        )}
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
      </dialog>
    </>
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
  /** Header gọn của khu làm việc cho ban quản lý và người giao hàng. */
  workspace?: boolean;
  authAction?: { label: string; to: string } | null;
}) {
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
        className={`${styles.header} ${transparent ? styles.transparent : ''} ${workspace ? styles.workspaceHeader : ''}`.trim()}
        data-theme={transparent ? 'dark' : undefined}
        data-compact={scrolled || undefined}
      >
        <div className={styles.headerInner}>
          <Brand />
          {workspace ? (
            <span className={styles.workspaceName}>
              {user?.role === 'shipper' ? 'Giao hàng' : 'Ban quản lý làng hoa'}
            </span>
          ) : (
            <nav className={styles.nav} aria-label="Điều hướng chính">
              <Navigation />
            </nav>
          )}
          <div className={styles.headerTools}>
            {!hideCart && (!user || user.role === 'buyer') && (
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
            {user && <NotificationBell userId={user.id} />}
            <MobileMenu
              user={user}
              inboxUnread={inboxUnread}
              login={guestAction}
              workspace={workspace}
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
  variant?: 'full' | 'slim' | 'minimal';
}) {
  if (variant === 'minimal') {
    return (
      <footer className={styles.footerCompact}>
        <div className={styles.footerCompactInner}>
          <span>vBloom · Ban quản lý làng hoa Tây Tựu</span>
          {demo && <small className={styles.demoLight}>Dữ liệu demo</small>}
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
            <Link to="/hoa">Khám phá hoa</Link>
            <Link to="/gia-hoa">Bảng giá sỉ</Link>
            <Link to="/ban-do">Bản đồ</Link>
            <Link to="/nguon-anh">Nguồn ảnh & giấy phép</Link>
            {demo && <small className={styles.demoLight}>Dữ liệu demo</small>}
          </div>
        </div>
      </footer>
    );
  }
  return (
    <footer className={styles.footer} data-theme="dark">
      <BrandImage name="night-market" alt="Chợ hoa lúc đêm" className={styles.footerImage} />
      <div className={styles.footerInner}>
        <div>
          <Brand />
          <p>
            Tinh hoa làng nghề,
            <br />
            muôn phương lan tỏa
          </p>
        </div>
        <div>
          <h2>Ghé thăm Tây Tựu</h2>
          <p>
            Không gian triển lãm số của làng hoa Tây Tựu, Hà Nội.
            <br />
            Kết nối nhà vườn và khách mua qua yêu cầu báo giá.
          </p>
          <Link to="/ban-do">Tìm đường đến nhà vườn</Link>
        </div>
        <div className={styles.footerMeta}>
          <Link to="/gia-hoa">Bảng giá hoa sỉ</Link>
          <Link to="/nguon-anh">Nguồn ảnh & giấy phép</Link>
          {demo && <small className={styles.demo}>Dữ liệu demo</small>}
          <small>Ban quản lý làng hoa Tây Tựu</small>
        </div>
      </div>
    </footer>
  );
}
