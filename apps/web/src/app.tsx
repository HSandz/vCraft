import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, createBrowserRouter } from 'react-router';
import { apiFetch } from './lib/api';
import styles from './app.module.css';

function Layout() {
  return (
    <div className={styles.layout}>
      <header className={styles.header}>
        <Link to="/" className={styles.brand}>
          vCraft <span>Hoa Tây Tựu</span>
        </Link>
      </header>
      <main id="main-content" className={styles.main}>
        <Outlet />
      </main>
      <footer className={styles.footer}>Tinh hoa làng nghề, muôn phương lan tỏa.</footer>
    </div>
  );
}

function EnvironmentPage() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) =>
      apiFetch<{ status: string; database: string }>('/api/health', { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });

  return (
    <>
      <p className={styles.eyebrow}>Không gian làm việc · Tây Tựu, Hà Nội</p>
      <h1>Chuẩn bị cho những mùa hoa.</h1>
      <p className={styles.intro}>
        vCraft sẽ kết nối câu chuyện nhà vườn, hành trình từng lô hoa và những đơn hàng chung. Hiện
        tại, đây là trang kiểm tra môi trường phát triển; các chức năng nghiệp vụ chưa được triển
        khai.
      </p>
      <section className={styles.status} aria-labelledby="connection-title">
        <h2 id="connection-title">Kết nối hệ thống</h2>
        <div aria-live="polite" role="status">
          {health.isFetching ? (
            <p>Đang kiểm tra kết nối…</p>
          ) : health.isError ? (
            <p className={styles.error}>
              Chưa kết nối được hệ thống. Hãy kiểm tra API, PostgreSQL và migration.
            </p>
          ) : health.data?.database === 'ready' ? (
            <p className={styles.success}>API và cơ sở dữ liệu đã sẵn sàng.</p>
          ) : (
            <p>Chưa có kết quả kiểm tra.</p>
          )}
        </div>
        <button type="button" disabled={health.isFetching} onClick={() => void health.refetch()}>
          {health.isFetching ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
        </button>
      </section>
    </>
  );
}

function NotFoundPage() {
  return (
    <>
      <p className={styles.eyebrow}>404</p>
      <h1>Không tìm thấy trang.</h1>
      <Link to="/">Về trang chủ</Link>
    </>
  );
}

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <EnvironmentPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
