import { useRef } from 'react';
import { Link, NavLink } from 'react-router';
import { roleHome, roleLabel, type User } from '../features/auth/api';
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
export function Brand() {
  return (
    <Link to="/" className={styles.brand} aria-label="vBloom Hoa Tây Tựu, trang chủ">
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
export function MobileMenu() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className={styles.menuButton}
        aria-haspopup="dialog"
        aria-controls="mobile-menu"
        onClick={() => dialog.current?.showModal()}
      >
        Menu <Icon name="menu" />
      </button>
      <dialog
        ref={dialog}
        id="mobile-menu"
        className={styles.mobileMenu}
        aria-label="Menu điều hướng"
        data-theme="dark"
      >
        <div className={styles.mobileTop}>
          <Brand />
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
          <Navigation close={() => dialog.current?.close()} />
        </nav>
        <p>Ghé vườn, gặp người trồng, theo một lứa hoa.</p>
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
  overHero = false,
  scrolled = false,
  hideLogin = false,
}: {
  user?: User | null;
  onLogout: () => void;
  overHero?: boolean;
  scrolled?: boolean;
  hideLogin?: boolean;
}) {
  const transparent = overHero && !scrolled;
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
          <MobileMenu />
          {(user || !hideLogin) && (
            <div className={styles.session}>
              <Link to={user ? roleHome(user) : '/dang-nhap'}>
                {user ? roleLabel[user.role] : 'Đăng nhập'}
              </Link>
            </div>
          )}
        </div>
      </header>
      {/* Header cố định không chiếm chỗ; khoảng trống giữ nguyên chiều cao đầy đủ nên thu gọn không làm trang nhảy. */}
      {!overHero && <div className={styles.spacer} aria-hidden="true" />}
      {user && (
        <nav className={styles.roleNav} aria-label="Không gian cá nhân">
          <span>{user.fullName}</span>
          <Link to={roleHome(user)}>Không gian {roleLabel[user.role].toLowerCase()}</Link>
          <Link to="/tai-khoan">Tài khoản</Link>
          <button onClick={onLogout}>Đăng xuất</button>
          {user.status !== 'active' && (
            <span>{user.status === 'pending' ? 'Hồ sơ chờ duyệt' : 'Hồ sơ bị từ chối'}</span>
          )}
        </nav>
      )}
    </>
  );
}
export function SiteFooter({ demo }: { demo?: boolean }) {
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
          <Link to="/nguon-anh">Nguồn ảnh & giấy phép</Link>
          {demo && <small className={styles.demo}>Dữ liệu demo</small>}
          <small>Ban quản lý làng hoa Tây Tựu</small>
        </div>
      </div>
    </footer>
  );
}
