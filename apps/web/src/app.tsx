import { useCart } from './features/retail/api';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Navigate,
  Outlet,
  createBrowserRouter,
  useLocation,
  useMatches,
  useNavigate,
  useNavigation,
  useRouteError,
  type RouteObject,
} from 'react-router';
import { ConfirmDialog, ErrorState, Loading, NotFound, Notice } from './components/ui';
import { useSession, sessionKey, logout as logoutRequest } from './features/auth/api';
import styles from './app.module.css';
import { SiteHeader, SiteFooter } from './components/chrome';
import { Toaster } from './components/toaster';
import { useInbox } from './features/messaging/api';
import { useHeroHeader, useHeroHeaderState } from './lib/header-mode';
import { internalPath, preloadPath, registerRoutes } from './lib/route-preload';
import { useDelayedFlag } from './lib/use-delayed-flag';
import { usePagePosition } from './lib/page-position';
import { isWorkspacePath } from './lib/workspace-path';
import { warmHeroQuery } from './components/card-transition';
import { warmProductDetail } from './features/catalog/product-photo-link';
import { artisanQuery } from './features/artisans/api';

const AUTH_ROUTES = new Set([
  '/dang-nhap',
  '/dang-ky',
  '/quen-mat-khau',
  '/dat-lai-mat-khau',
  '/xac-minh-email',
]);

function Layout() {
  const [logoutOpen, setLogoutOpen] = useState(false);
  const session = useSession();
  const user = session.data?.user;
  const inboxUnread = useInbox(user);
  const cartCount = useCart().data?.count ?? 0;
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const navigation = useNavigation();
  const logout = useMutation({
    mutationFn: logoutRequest,
    onSuccess: async () => {
      await navigate('/', { replace: true, flushSync: true });
      client.clear();
      client.setQueryData(sessionKey, { user: null });
      setLogoutOpen(false);
    },
  });
  useEffect(() => {
    const root = document.documentElement;
    const keyboard = () => {
      root.dataset.input = 'keyboard';
    };
    const pointer = () => {
      root.dataset.input = 'pointer';
    };
    // Trỏ chuột, chạm hay focus vào liên kết nội bộ: tải trước mã trang đích và dữ liệu chi tiết hoa/nhà vườn.
    const intent = (event: Event) => {
      if (
        event instanceof PointerEvent &&
        event.type === 'pointerover' &&
        event.pointerType !== 'mouse'
      )
        return;
      const path = internalPath(event.target);
      if (!path) return;
      preloadPath(path);
      const productMatch = /^\/hoa\/([^/?#]+)$/.exec(path);
      if (productMatch) {
        try {
          warmProductDetail(client, decodeURIComponent(productMatch[1]!));
        } catch {
          /* Bỏ qua đường dẫn mã hóa không hợp lệ. */
        }
        return;
      }
      const artisanMatch = /^\/nha-vuon\/([^/?#]+)$/.exec(path);
      if (artisanMatch) {
        try {
          const slug = decodeURIComponent(artisanMatch[1]!);
          warmHeroQuery(
            client,
            artisanQuery(slug),
            (detail) => (detail.gardenPhotos[0] ?? detail.avatar)?.medium,
          );
        } catch {
          /* Bỏ qua đường dẫn mã hóa không hợp lệ. */
        }
      }
    };
    document.addEventListener('keydown', keyboard, true);
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('pointerover', intent, { passive: true });
    document.addEventListener('focusin', intent);
    document.addEventListener('touchstart', intent, { passive: true });
    return () => {
      document.removeEventListener('keydown', keyboard, true);
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('pointerover', intent);
      document.removeEventListener('focusin', intent);
      document.removeEventListener('touchstart', intent);
      delete root.dataset.input;
    };
  }, [client]);
  // TK-29: một phần tử 24 px ở đầu trang; khi nó rời khung nhìn thì header thu gọn và (trên trang có
  // ảnh mở đầu) chuyển sang nền đặc. Đồng bộ ngay cùng `usePagePosition` trước khung vẽ đầu để không trễ 1–3 khung.
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const syncHeaderScroll = useCallback((y: number) => {
    const next = y > 24;
    document.documentElement.dataset.header = next ? 'compact' : 'top';
    setScrolled((prev) => (prev === next ? prev : next));
  }, []);
  usePagePosition(syncHeaderScroll);
  useEffect(() => {
    const element = sentinel.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      const next = !entry!.isIntersecting;
      document.documentElement.dataset.header = next ? 'compact' : 'top';
      setScrolled((prev) => (prev === next ? prev : next));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.header = scrolled ? 'compact' : 'top';
  }, [scrolled]);
  // Trang chủ luôn có ảnh mở đầu nên biết ngay từ lần vẽ đầu, tránh nháy nền đặc rồi mới trong suốt.
  const matches = useMatches();
  // Chuyển giữa hai trang khu làm việc thì route khung tự hiện vòng xoay trong vùng nội dung, thanh
  // bên giữ nguyên. Các lần chuyển khác chỉ thay vùng `<main>` bằng vòng xoay (header, chân trang giữ
  // nguyên), và chỉ khi mã trang tải lâu hơn khoảng trễ ngắn, để lần chuyển nhanh không nháy.
  const pendingPath = navigation.location?.pathname;
  const shellKeeps =
    isWorkspacePath(location.pathname) && pendingPath !== undefined && isWorkspacePath(pendingPath);
  const pagePending = useDelayedFlag(navigation.state === 'loading' && !shellKeeps);
  const heroPage = useHeroHeaderState(
    !pagePending && matches.some((match) => (match.handle as { hero?: boolean } | undefined)?.hero),
  );
  const isMapRoute = matches.some((match) => match.id === 'village-map');
  const authPath = location.pathname.replace(/\/$/, '');
  const isAuthRoute = AUTH_ROUTES.has(authPath);
  const isWorkspaceRoute = isWorkspacePath(location.pathname);
  const isCheckoutRoute = /^\/(?:gio-hang|thanh-toan)(?:\/|$)/.test(location.pathname);
  const authAction = isAuthRoute
    ? authPath === '/dang-nhap'
      ? { label: 'Đăng ký', to: '/dang-ky' }
      : { label: 'Đăng nhập', to: '/dang-nhap' }
    : undefined;
  return (
    <>
      <div ref={sentinel} className={styles.sentinel} aria-hidden="true" />
      <a className={styles.skip} href="#main-content">
        Đến nội dung chính
      </a>
      <SiteHeader
        user={user}
        inboxUnread={inboxUnread}
        cartCount={cartCount}
        onLogout={() => setLogoutOpen(true)}
        overHero={heroPage}
        scrolled={scrolled}
        authAction={authAction}
        authOnly={isAuthRoute}
        hideCart={isAuthRoute}
        workspace={isWorkspaceRoute && Boolean(user)}
      />
      <main
        id="main-content"
        className={`${styles.main} ${isMapRoute ? styles.mapMain : ''} ${
          location.pathname === '/' ||
          isMapRoute ||
          location.pathname === '/lang-hoa' ||
          location.pathname === '/trai-nghiem' ||
          location.pathname.startsWith('/lo/') ||
          location.pathname.startsWith('/nha-vuon/') ||
          isAuthRoute
            ? styles.fullWidth
            : ''
        }`}
      >
        {pagePending ? <Loading label="Đang mở trang…" /> : <Outlet />}
      </main>
      {/* Khu làm việc không có chân trang; giỏ hàng và thanh toán dùng chân trang gọn để không kéo mắt khỏi nút đặt mua. */}
      {!isMapRoute && !isAuthRoute && !isWorkspaceRoute && (
        <SiteFooter variant={isCheckoutRoute ? 'slim' : 'full'} />
      )}
      <Toaster />
      <ConfirmDialog
        open={logoutOpen}
        title="Đăng xuất khỏi vBloom?"
        busy={logout.isPending}
        onClose={() => setLogoutOpen(false)}
        onConfirm={() => logout.mutate()}
      >
        <p>Phiên làm việc trên thiết bị này sẽ được đóng.</p>
        {logout.isError && <Notice tone="error">{logout.error.message}</Notice>}
      </ConfirmDialog>
    </>
  );
}
function RouteError() {
  const error = useRouteError();
  // Trang lỗi không có ảnh mở đầu: header phải đặc dù route khai `handle.hero`.
  useHeroHeader(false);
  return (
    <ErrorState
      error={error instanceof Error ? error : new Error('Không mở được trang.')}
      retry={() => window.location.reload()}
    />
  );
}
/**
 * Tải mã trang thất bại (mất mạng, bản triển khai mới đổi tên chunk) thì react-router để vùng nội dung
 * trống, không gọi `errorElement`; thay bằng màn lỗi có nút tải lại.
 */
function withErrorScreen(route: RouteObject): RouteObject {
  const load = route.lazy;
  return {
    ...route,
    errorElement: <RouteError />,
    ...(typeof load === 'function' && {
      lazy: () => load().catch(() => ({ Component: RouteError })),
    }),
  } as RouteObject;
}
const pageRoutes: RouteObject[] = [
  {
    index: true,
    handle: { hero: true },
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
    handle: { hero: true },
    lazy: async () => ({ Component: (await import('./features/artisans/pages')).ArtisanPage }),
  },
  {
    id: 'village-map',
    path: 'ban-do',
    lazy: async () => ({ Component: (await import('./features/village-map/page')).MapPage }),
  },
  {
    path: 'lang-hoa',
    handle: { hero: true },
    lazy: async () => ({
      Component: (await import('./features/village/village-page')).VillagePage,
    }),
  },
  {
    path: 'trai-nghiem',
    handle: { hero: true },
    lazy: async () => ({
      Component: (await import('./features/tourism/list-page')).TourListPage,
    }),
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
  ...['dang-nhap', 'dang-ky'].map((path) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/auth/pages')).AuthPage }),
  })),
  { path: 'dang-ky/nha-vuon', element: <Navigate to="/mo-nha-vuon" replace /> },
  {
    path: 'mo-nha-vuon',
    lazy: async () => ({
      Component: (await import('./features/artisans/apply')).FarmApplyPage,
    }),
  },
  {
    path: 'quen-mat-khau',
    lazy: async () => ({
      Component: (await import('./features/auth/password-reset')).ForgotPasswordPage,
    }),
  },
  {
    path: 'dat-lai-mat-khau',
    lazy: async () => ({
      Component: (await import('./features/auth/password-reset')).ResetPasswordPage,
    }),
  },
  {
    path: 'xac-minh-email',
    lazy: async () => ({
      Component: (await import('./features/auth/email-verification')).EmailVerificationPage,
    }),
  },
  {
    path: 'gio-hang',
    lazy: async () => ({ Component: (await import('./features/retail/cart')).CartPage }),
  },
  {
    path: 'thanh-toan',
    lazy: async () => ({
      Component: (await import('./features/retail/checkout')).CheckoutPage,
    }),
  },
  {
    path: 'khach-hang',
    lazy: async () => ({
      Component: (await import('./features/workspace/buyer-dashboard')).BuyerDashboardPage,
    }),
  },
  ...(
    [
      ['don-mua', 'RetailOrdersPage'],
      ['don-mua/:id', 'RetailOrderPage'],
      ['quan-ly/don-ban-le', 'FarmRetailPage'],
      ['quan-ly/don-ban-le/:id', 'FarmRetailPage'],
    ] as const
  ).map(([path, page]) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/retail/pages'))[page] }),
  })),
  ...['hop-thu', 'hop-thu/:id'].map((path) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/messaging/pages')).InboxPage }),
  })),
  {
    path: 'tai-khoan',
    lazy: async () => ({ Component: (await import('./features/auth/pages')).AccountPage }),
  },
  {
    path: 'thong-bao',
    lazy: async () => ({
      Component: (await import('./features/notifications/page')).NotificationsPage,
    }),
  },
  {
    path: 'quan-ly',
    lazy: async () => ({
      Component: (await import('./features/workspace/farm-overview')).ArtisanOverview,
    }),
  },
  {
    path: 'quan-tri',
    lazy: async () => ({
      Component: (await import('./features/workspace/admin-overview')).AdminOverview,
    }),
  },
  ...(
    [
      ['yeu-cau-bao-gia', 'BuyerRequestsPage'],
      ['yeu-cau-bao-gia/tao', 'NewRequestPage'],
      ['yeu-cau-bao-gia/:id', 'BuyerRequestPage'],
    ] as const
  ).map(([path, page]) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/quotations/buyer'))[page] }),
  })),
  ...(
    [
      ['don-hang', 'BuyerOrdersPage'],
      ['don-hang/:id', 'BuyerOrderPage'],
    ] as const
  ).map(([path, page]) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/orders/pages'))[page] }),
  })),
  {
    path: 'quan-ly/ho-so',
    lazy: async () => ({
      Component: (await import('./features/artisans/manage')).MyProfilePage,
    }),
  },
  {
    path: 'quan-ly/san-pham',
    lazy: async () => ({
      Component: (await import('./features/catalog/manage')).MyProductsPage,
    }),
  },
  ...(
    [
      ['quan-ly/lo', 'MyBatchesPage'],
      ['quan-ly/lo/:id', 'MyBatchPage'],
    ] as const
  ).map(([path, page]) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/traceability/manage'))[page] }),
  })),
  ...(
    [
      ['quan-ly/yeu-cau-nhan-duoc', 'ArtisanInvitationsPage'],
      ['quan-ly/yeu-cau-nhan-duoc/:id', 'ArtisanInvitationPage'],
    ] as const
  ).map(([path, page]) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/quotations/artisan'))[page] }),
  })),
  ...(
    [
      ['quan-ly/phan-viec', 'ArtisanOrdersPage'],
      ['quan-ly/phan-viec/:id', 'ArtisanOrderPage'],
    ] as const
  ).map(([path, page]) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/orders/artisan'))[page] }),
  })),
  {
    path: 'quan-ly/danh-gia',
    lazy: async () => ({
      Component: (await import('./features/reviews/manage')).ArtisanReviewsPage,
    }),
  },
  ...(
    [
      ['quan-tri/duyet-nha-vuon', 'AdminArtisansPage'],
      ['quan-tri/duyet-nha-vuon/:id', 'AdminArtisanPage'],
    ] as const
  ).map(([path, page]) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/artisans/admin'))[page] }),
  })),
  {
    path: 'quan-tri/danh-gia',
    lazy: async () => ({
      Component: (await import('./features/reviews/admin')).AdminReviewsPage,
    }),
  },
  ...(
    [
      ['quan-tri/dieu-phoi', 'AdminCoordinationPage'],
      ['quan-tri/dieu-phoi/:id', 'AdminCoordinationDetailPage'],
    ] as const
  ).map(([path, page]) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/quotations/admin'))[page] }),
  })),
  ...(
    [
      ['quan-tri/don-hang', 'AdminOrdersPage'],
      ['quan-tri/don-hang/:id', 'AdminOrderPage'],
      ['quan-tri/don-ban-le', 'AdminRetailOrdersPage'],
    ] as const
  ).map(([path, page]) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/orders/admin'))[page] }),
  })),
  {
    path: 'quan-tri/diem-chung',
    lazy: async () => ({
      Component: (await import('./features/village-map/admin')).AdminLandmarksPage,
    }),
  },
  {
    path: 'quan-ly/vi-tien',
    lazy: async () => ({ Component: (await import('./features/payments/wallet')).WalletPage }),
  },
  {
    path: 'quan-tri/tai-chinh',
    lazy: async () => ({
      Component: (await import('./features/payments/finance')).FinancePage,
    }),
  },
  {
    path: 'giao-hang',
    lazy: async () => ({
      Component: (await import('./features/logistics/pages')).DeliveryPage,
    }),
  },
  ...['khieu-nai/ban-le', 'khieu-nai/ban-le/:id', 'quan-ly/khieu-nai/ban-le/:id'].map((path) => ({
    path,
    lazy: async () => ({
      Component: (await import('./features/retail/disputes')).RetailDisputePage,
    }),
  })),
  ...(['khieu-nai', 'quan-ly/khieu-nai'] as const).map((path) => ({
    path,
    lazy: async () => ({ Component: (await import('./features/disputes/pages')).DisputesPage }),
  })),
  ...(['khieu-nai/:id', 'quan-ly/khieu-nai/:id', 'quan-tri/phan-anh/:id'] as const).map((path) => ({
    path,
    lazy: async () => ({
      Component: (await import('./features/disputes/pages')).DisputePage,
    }),
  })),
  {
    path: 'quan-tri/phan-anh',
    lazy: async () => ({
      Component: (await import('./features/disputes/pages')).AdminDisputesPage,
    }),
  },
  {
    path: 'quan-tri/phan-anh-khach',
    lazy: async () => ({
      Component: (await import('./features/orders/complaints')).AdminComplaintsPage,
    }),
  },
  {
    path: 'quan-tri/tai-khoan',
    lazy: async () => ({
      Component: (await import('./features/auth/admin')).AdminAccountsPage,
    }),
  },
  {
    path: 'quan-tri/loai-hoa',
    lazy: async () => ({
      Component: (await import('./features/catalog/admin-categories')).AdminCategoriesPage,
    }),
  },
  {
    path: 'quan-tri/lo',
    lazy: async () => ({
      Component: (await import('./features/traceability/admin')).AdminBatchesPage,
    }),
  },
  {
    path: 'quan-tri/tin',
    lazy: async () => ({
      Component: (await import('./features/community/admin')).AdminNewsPage,
    }),
  },
  {
    path: 'quan-tri/ve-tham-quan',
    lazy: async () => ({
      Component: (await import('./features/tourism/admin')).AdminTourReportsPage,
    }),
  },
  {
    path: 'trai-nghiem/:id',
    lazy: async () => ({
      Component: (await import('./features/tourism/pages')).TourExperiencePage,
    }),
  },
  {
    path: 've-tham-quan',
    lazy: async () => ({
      Component: (await import('./features/tourism/pages')).TourBookingsPage,
    }),
  },
  {
    path: 've-tham-quan/:code',
    lazy: async () => ({
      Component: (await import('./features/tourism/pages')).TourBookingDetailPage,
    }),
  },
  {
    path: 'quan-ly/tham-quan',
    lazy: async () => ({
      Component: (await import('./features/tourism/manage')).FarmTourismPage,
    }),
  },
  {
    path: 'gia-hoa',
    lazy: async () => ({
      Component: (await import('./features/community/price-board')).PriceBoardPage,
    }),
  },
  {
    path: 'quan-tri/gia-hoa',
    lazy: async () => ({
      Component: (await import('./features/community/admin-price-board')).AdminPriceBoardPage,
    }),
  },
  {
    path: 'quan-ly/thong-ke',
    lazy: async () => ({
      Component: (await import('./features/analytics/pages')).FarmAnalyticsPage,
    }),
  },
  {
    path: 'quan-tri/thong-ke',
    lazy: async () => ({
      Component: (await import('./features/analytics/admin-statistics')).AdminAnalyticsPage,
    }),
  },
  { path: '*', Component: NotFound },
].map(withErrorScreen);
const inWorkspace = (route: RouteObject) =>
  Boolean(route.path) && isWorkspacePath(`/${route.path}`);
export const router = createBrowserRouter([
  {
    Component: Layout,
    children: [
      ...pageRoutes.filter((route) => !inWorkspace(route)),
      // Route khung không có đường dẫn: mọi trang khu làm việc dùng chung một thanh bên đã dựng sẵn.
      withErrorScreen({
        id: 'workspace',
        lazy: async () => ({
          Component: (await import('./features/workspace/layout')).WorkspaceShell,
        }),
        children: pageRoutes.filter(inWorkspace),
      }),
    ],
  },
]);
registerRoutes(router.routes);
