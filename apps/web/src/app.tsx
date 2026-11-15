import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Link,
  NavLink,
  Outlet,
  createBrowserRouter,
  useLocation,
  useNavigate,
  useNavigation,
  useRouteError,
} from 'react-router';
import { apiFetch } from './lib/api';
import { ConfirmDialog, ErrorState, Loading, NotFound } from './components/ui';
import { useSession, roleHome, roleLabel, sessionKey } from './features/auth/api';
import styles from './app.module.css';

function Brand() {
  return (
    <Link to="/" className={styles.brand} aria-label="vBloom Hoa Tây Tựu, trang chủ">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="1.6">
          {Array.from({ length: 12 }, (_, petal) => (
            <ellipse
              key={petal}
              cx="20"
              cy="9"
              rx="2.7"
              ry="6"
              transform={`rotate(${petal * 30} 20 20)`}
            />
          ))}
        </g>
        <circle cx="20" cy="20" r="3.5" fill="currentColor" />
      </svg>
      <span>
        vBloom<small>Hoa Tây Tựu</small>
      </span>
    </Link>
  );
}
function Layout() {
  const [menu, setMenu] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const session = useSession();
  const user = session.data?.user;
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const navigation = useNavigation();
  const meta = useQuery({
    queryKey: ['meta'],
    queryFn: () => apiFetch<{ demo: boolean }>('/api/health/meta'),
    staleTime: Infinity,
    retry: false,
  });
  const logout = useMutation({
    mutationFn: () => apiFetch('/api/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      client.clear();
      client.setQueryData(sessionKey, { user: null });
      setLogoutOpen(false);
      navigate('/');
    },
  });
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  const closeMenu = () => setMenu(false);
  return (
    <>
      <a className={styles.skip} href="#main-content">
        Đến nội dung chính
      </a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Brand />
          <button
            className={styles.menuButton}
            aria-expanded={menu}
            aria-controls="main-nav"
            onClick={() => setMenu(!menu)}
          >
            {menu ? 'Đóng' : 'Menu'} <span aria-hidden="true">☰</span>
          </button>
          <nav
            id="main-nav"
            className={`${styles.nav} ${menu ? styles.navOpen : ''}`}
            aria-label="Điều hướng chính"
            onClick={closeMenu}
          >
            <NavLink to="/hoa">Khám phá hoa</NavLink>
            <NavLink to="/nha-vuon">Nhà vườn</NavLink>
            <NavLink to="/ban-do">Bản đồ</NavLink>
            <NavLink to="/tin-tuc">Chuyện làng hoa</NavLink>
            <NavLink to="/tra-cuu">Tra cứu lô</NavLink>
          </nav>
          <div className={styles.session}>
            {user ? (
              <>
                <Link to={roleHome(user)} className={styles.accountLink}>
                  {roleLabel[user.role]}
                </Link>
              </>
            ) : (
              <Link to="/dang-nhap">Đăng nhập</Link>
            )}
          </div>
        </div>
        {user && (
          <nav className={styles.roleNav} aria-label="Không gian cá nhân">
            <span>{user.fullName}</span>
            <Link to={roleHome(user)}>Không gian {roleLabel[user.role].toLowerCase()}</Link>
            <Link to="/tai-khoan">Tài khoản</Link>
            <button onClick={() => setLogoutOpen(true)}>Đăng xuất</button>
            {user.status !== 'active' && (
              <span>{user.status === 'pending' ? 'Hồ sơ chờ duyệt' : 'Hồ sơ bị từ chối'}</span>
            )}
          </nav>
        )}
      </header>
      <main id="main-content" className={styles.main}>
        {navigation.state !== 'idle' && <Loading label="Đang mở trang…" />}
        <Outlet />
      </main>
      <footer className={styles.footer}>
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
          {meta.data?.demo && <small className={styles.demo}>Dữ liệu demo</small>}
          <small>Ban quản lý làng hoa Tây Tựu</small>
        </div>
      </footer>
      <ConfirmDialog
        open={logoutOpen}
        title="Đăng xuất khỏi vBloom?"
        busy={logout.isPending}
        onClose={() => setLogoutOpen(false)}
        onConfirm={() => logout.mutate()}
      >
        <p>Phiên làm việc trên thiết bị này sẽ được đóng.</p>
        {logout.isError && <p role="alert">{logout.error.message}</p>}
      </ConfirmDialog>
    </>
  );
}
function RouteError() {
  const error = useRouteError();
  return (
    <ErrorState
      error={error instanceof Error ? error : new Error('Không mở được trang.')}
      retry={() => window.location.reload()}
    />
  );
}
const stage = (role: 'buyer' | 'artisan' | 'admin', title: string) => async () => {
  const { StagePage } = await import('./features/auth/pages');
  return { Component: () => <StagePage role={role} title={title} /> };
};
export const router = createBrowserRouter([
  {
    Component: Layout,
    children: [
      {
        index: true,
        lazy: async () => ({ Component: (await import('./features/catalog/home-page')).HomePage }),
      },
      {
        path: 'hoa',
        lazy: async () => ({ Component: (await import('./features/catalog/pages')).CatalogPage }),
      },
      {
        path: 'hoa/:slug',
        lazy: async () => ({ Component: (await import('./features/catalog/pages')).ProductPage }),
      },
      {
        path: 'nha-vuon',
        lazy: async () => ({ Component: (await import('./features/artisans/pages')).ArtisansPage }),
      },
      {
        path: 'nha-vuon/:slug',
        lazy: async () => ({ Component: (await import('./features/artisans/pages')).ArtisanPage }),
      },
      {
        path: 'ban-do',
        lazy: async () => ({ Component: (await import('./features/village-map/page')).MapPage }),
      },
      {
        path: 'lo/:code',
        lazy: async () => ({
          Component: (await import('./features/traceability/pages')).TracePage,
        }),
      },
      {
        path: 'tra-cuu',
        lazy: async () => ({
          Component: (await import('./features/traceability/pages')).LookupPage,
        }),
      },
      {
        path: 'tin-tuc',
        lazy: async () => ({ Component: (await import('./features/community/pages')).NewsPage }),
      },
      {
        path: 'tin-tuc/:slug',
        lazy: async () => ({
          Component: (await import('./features/community/pages')).NewsDetailPage,
        }),
      },
      {
        path: 'nguon-anh',
        lazy: async () => ({
          Component: (await import('./features/catalog/credits-page')).CreditsPage,
        }),
      },
      ...['dang-nhap', 'dang-ky', 'dang-ky/nha-vuon'].map((path) => ({
        path,
        lazy: async () => ({ Component: (await import('./features/auth/pages')).AuthPage }),
      })),
      {
        path: 'tai-khoan',
        lazy: async () => ({ Component: (await import('./features/auth/pages')).AccountPage }),
      },
      ...['yeu-cau-bao-gia/:id', 'yeu-cau-bao-gia', 'yeu-cau-bao-gia/tao'].map((path) => ({
        path,
        lazy: stage('buyer', 'Yêu cầu báo giá'),
      })),
      { path: 'don-hang', lazy: stage('buyer', 'Đơn hàng của tôi') },
      ...[
        'quan-ly/ho-so',
        'quan-ly/lo/:id',
        'quan-ly/phan-viec',
        'quan-ly/yeu-cau-nhan-duoc/:id',
      ].map((path) => ({ path, lazy: stage('artisan', 'Không gian nhà vườn') })),
      ...[
        'quan-tri',
        'quan-tri/duyet-nha-vuon/:id',
        'quan-tri/dieu-phoi/:id',
        'quan-tri/don-hang/:id',
      ].map((path) => ({ path, lazy: stage('admin', 'Không gian Ban quản lý') })),
      { path: '*', Component: NotFound },
    ].map((route) => ({ ...route, errorElement: <RouteError /> })),
  },
]);
