import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ActionLink } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import type { Page } from '../../lib/types';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { listNews, type News } from '../community/api';
import { date } from '../../lib/format';
import { QueryContent, Workspace } from './layout';
import styles from './workspace.module.css';

const buyerLinks = [
  { label: 'Yêu cầu báo giá', to: '/yeu-cau-bao-gia', api: '/api/quotation-requests?pageSize=1' },
  { label: 'Đơn hàng', to: '/don-hang', api: '/api/orders' },
];

const adminLinks = [
  {
    label: 'Hồ sơ chờ duyệt',
    to: '/quan-tri/duyet-nha-vuon',
    api: '/api/admin/artisans?status=pending&pageSize=1',
  },
  {
    label: 'Yêu cầu cần điều phối',
    to: '/quan-tri/dieu-phoi',
    api: '/api/admin/quotation-requests?coordination=1&pageSize=1',
  },
  { label: 'Đơn trễ hạn', to: '/quan-tri/don-hang?tre-han=1', api: '/api/orders?late=1' },
];

function WorkCounts({ links }: { links: typeof adminLinks }) {
  const userId = useSession().data?.user?.id;
  const queries = useQueries({
    queries: links.map(({ api }) => ({
      queryKey: ['overview', userId, api],
      queryFn: ({ signal }: { signal: AbortSignal }) => apiFetch<Page<unknown>>(api, { signal }),
    })),
  });

  return (
    <section className={styles.panel}>
      <h2>Công việc</h2>
      <ul className={styles.list}>
        {links.map(({ label, to }, index) => (
          <li key={label}>
            <Link to={to}>{label}</Link>
            <QueryContent
              query={queries[index]!}
              empty={(data) => data.total === 0}
              emptyTitle="Chưa có mục nào"
              next="Mục mới sẽ xuất hiện khi có cập nhật."
            >
              {(data) => <p className={styles.meta}>{data.total} mục</p>}
            </QueryContent>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BuyerOverview() {
  return (
    <Protected roles={['buyer']}>
      <Workspace
        title="Yêu cầu báo giá"
        actions={<ActionLink to="/yeu-cau-bao-gia/tao">Tạo yêu cầu</ActionLink>}
      >
        <WorkCounts links={buyerLinks} />
      </Workspace>
    </Protected>
  );
}

export function AdminOverview() {
  return (
    <Protected roles={['admin']}>
      <Workspace title="Tổng quan Ban quản lý">
        <WorkCounts links={adminLinks} />
      </Workspace>
    </Protected>
  );
}

export function ArtisanOverview() {
  return (
    <Protected roles={['artisan']} active>
      <Workspace title="Tổng quan nhà vườn">
        <ArtisanNews />
      </Workspace>
    </Protected>
  );
}

function ArtisanNews() {
  const userId = useSession().data?.user?.id;
  const pinned = useQuery({
    queryKey: ['overview', userId, 'pinned'],
    queryFn: ({ signal }) => listNews({ pageSize: 50 }, signal),
  });
  const utility = useQuery({
    queryKey: ['overview', userId, 'utility'],
    queryFn: ({ signal }) => listNews({ category: 'lich-cup-dien-nuoc', pageSize: 5 }, signal),
  });
  const section = (title: string, query: typeof utility, pick: (data: Page<News>) => News[]) => (
    <section className={styles.panel}>
      <h2>{title}</h2>
      <QueryContent
        query={query}
        empty={(data) => !pick(data).length}
        emptyTitle="Chưa có tin"
        next={<Link to="/tin-tuc">Xem các tin khác</Link>}
      >
        {(data) => (
          <ul className={styles.list}>
            {pick(data).map((news) => (
              <li key={news.id}>
                <Link to={`/tin-tuc/${news.slug}`}>{news.title}</Link>
                <p className={styles.meta}>
                  {date(news.publishedAt)}
                  {news.scope === 'internal' ? ' · Nội bộ' : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </QueryContent>
    </section>
  );
  return (
    <>
      {section('Tin ghim', pinned, (data) => data.items.filter((item) => item.pinned))}
      {section('Lịch cúp điện, nước', utility, (data) => data.items)}
    </>
  );
}

export function ArtisanProfileStatus() {
  return (
    <Protected roles={['artisan']}>
      <ProfileStatus />
    </Protected>
  );
}

function ProfileStatus() {
  const user = useSession().data?.user;
  return (
    <Workspace title="Hồ sơ nhà vườn">
      <section className={styles.panel}>
        <h2>
          {user?.status === 'pending'
            ? 'Đang chờ Ban quản lý duyệt'
            : user?.status === 'rejected'
              ? 'Hồ sơ bị từ chối'
              : 'Hồ sơ đã được duyệt'}
        </h2>
        {user?.statusReason && <p>{user.statusReason}</p>}
      </section>
    </Workspace>
  );
}
