import { inboxRoles } from '../features/messaging/api';
import { useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { roleHome, type User } from '../features/auth/api';
import { roleLinkGroups } from '../features/workspace/navigation';
import { useWorkspaceNavBadges } from '../features/workspace/work-items';
import { useNotifications, useNotificationStream } from '../features/notifications/api';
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
function AccountLinks({
  user,
  unread,
  inboxUnread,
  close,
  onLogout,
}: {
  user: User;
  unread: number;
  inboxUnread: number;
  close: () => void;
  onLogout: () => void;
}) {
  const { byRoute } = useWorkspaceNavBadges(user);
  const home = roleHome(user);
  const groups = roleLinkGroups(user)
    .map((group) => ({
      ...group,
      items: group.items.filter(
        ({ to }) => to !== home && to !== '/thong-bao' && to !== '/tai-khoan',
      ),
    }))
    .filter((group) => group.items.length > 0);
  const showGroupLabels = groups.length > 1;
  return (
    <nav className={styles.accountLinks} aria-label="Tài khoản và công việc">
      <NavLink to={home} end onClick={close}>
        <span>Không gian của tôi</span>
      </NavLink>
      {groups.map((group, index) => (
        <div key={group.label ?? `g-${index}`} className={styles.accountGroup}>
          {showGroupLabels && group.label && (
            <span className={styles.accountGroupLabel}>{group.label}</span>
          )}
          {group.items.map(({ to, label, end }) => {
            const badge = byRoute[to];
            return (
              <NavLink key={to} to={to} end={end} onClick={close}>
                <span>{label}</span>
                {badge && (
                  <>
                    <small
                      className={`${styles.accountBadge} ${
                        badge.tone === 'danger' ? styles.accountBadgeDanger : ''
                      }`.trim()}
                      aria-hidden="true"
                    >
                      {badge.count > 99 ? '99+' : badge.count}
                    </small>
                    <span className={styles.srOnly}> ({badge.label})</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      ))}
      <div className={styles.accountGroup}>
        {showGroupLabels && <span className={styles.accountGroupLabel}>Cá nhân</span>}
        <NavLink to="/thong-bao" onClick={close}>
          <span>Thông báo{unread > 0 ? ` (${unread} chưa đọc)` : ''}</span>
        </NavLink>
        {user.status === 'active' && inboxRoles.some((role) => role === user.role) && (
          <NavLink to="/hop-thu" onClick={close}>
            <span>Hộp thư{inboxUnread > 0 ? ` (${inboxUnread} chưa đọc)` : ''}</span>
          </NavLink>
        )}
        <NavLink to="/tai-khoan" onClick={close}>
          <span>Tài khoản</span>
        </NavLink>
      </div>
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
  unread,
  inboxUnread,
  login,
  onLogout,
}: {
  user?: User | null;
  unread: number;
  inboxUnread: number;
  login?: { label: string; to: string } | null;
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
        <nav aria-label="Điều hướng chính">
          <Navigation close={close} />
        </nav>
        {user ? (
          <AccountLinks
            user={user}
            unread={unread}
            inboxUnread={inboxUnread}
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
  authAction,
}: {
  user?: User | null;
  inboxUnread?: number;
  cartCount?: number;
  onLogout: () => void;
  overHero?: boolean;
  scrolled?: boolean;
  hideLogin?: boolean;
  authAction?: { label: string; to: string } | null;
}) {
  const transparent = overHero && !scrolled;
  const { pathname, search, hash } = useLocation();
  useNotificationStream(user?.id);
  const unread = useNotifications(user?.id).data?.unread ?? 0;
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
        className={`${styles.header} ${transparent ? styles.transparent : ''}`}
        data-theme={transparent ? 'dark' : undefined}
        data-compact={scrolled || undefined}
      >
        <div className={styles.headerInner}>
          <Brand />
          <nav className={styles.nav} aria-label="Điều hướng chính">
            <Navigation />
          </nav>
          <div className={styles.headerTools}>
            {(!user || user.role === 'buyer') && (
              <Link
                to="/gio-hang"
                className={styles.cartLink}
                aria-label={cartCount ? `Giỏ hàng, ${cartCount} sản phẩm` : 'Giỏ hàng'}
              >
                <Icon name="package" />
                {cartCount > 0 && (
                  <small aria-hidden="true">{cartCount > 99 ? '99+' : cartCount}</small>
                )}
              </Link>
            )}
            <MobileMenu
              user={user}
              unread={unread}
              inboxUnread={inboxUnread}
              login={guestAction}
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
                      {unread > 0 && (
                        <>
                          <small aria-hidden="true">{unread}</small>
                          <span className={styles.srOnly}> {unread} thông báo chưa đọc</span>
                        </>
                      )}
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
                        unread={unread}
                        inboxUnread={inboxUnread}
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
