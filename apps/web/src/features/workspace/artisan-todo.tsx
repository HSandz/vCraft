import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { apiFetch } from '../../lib/api';
import { date, dateTime, unitName } from '../../lib/format';
import { useSession } from '../auth/api';
import { QueryContent } from './layout';
import styles from './workspace.module.css';

/** Phản hồi của `GET /api/my/work`: tổng số và vài mục gần hạn nhất của từng nhóm việc. */
interface Work {
  awaitingBid: {
    total: number;
    items: {
      id: string;
      code: string;
      title: string;
      quantity: number | null;
      unit: string | null;
      neededOn: string | null;
      bidDeadline: string | null;
    }[];
  };
  allocations: {
    total: number;
    items: {
      id: string;
      orderId: string;
      code: string;
      title: string;
      status: 'pending' | 'in_production';
      quantity: number;
      unit: string | null;
      committedOn: string;
      late: boolean;
    }[];
  };
  draftBatches: {
    total: number;
    items: { id: string; code: string; name: string; productName: string; startDate: string }[];
  };
  /** Đề nghị nhận thêm số lượng đang chờ nhà vườn xác nhận (QT-PB-18). */
  reallocations: {
    total: number;
    items: {
      id: string;
      requestCode: string;
      requestTitle: string;
      quantity: number;
      unit: string | null;
      unitPrice: number;
      committedOn: string;
    }[];
  };
}

const quantity = (value: number | null, unit: string | null) =>
  value === null ? '' : `${value.toLocaleString('vi-VN')} ${unitName[unit ?? ''] ?? ''}`.trim();

/**
 * Bảng "Việc cần làm" ở tổng quan nhà vườn: ba danh sách (yêu cầu chờ chào giá, phần việc cần bắt đầu hoặc
 * giao, lô nháp chưa công bố) từ một lần gọi `GET /api/my/work`. Mỗi danh sách có trạng thái tải, rỗng và
 * lỗi riêng; mỗi mục dẫn tới màn hình xử lý, và "Xem tất cả" khi còn nhiều hơn số mục hiển thị.
 */
export function ArtisanTodo() {
  const userId = useSession().data?.user?.id;
  const query = useQuery({
    queryKey: ['overview', userId, 'work'],
    queryFn: ({ signal }) => apiFetch<Work>('/api/my/work', { signal }),
  });
  const section = <T extends { total: number; items: unknown[] }>(
    title: string,
    pick: (data: Work) => T,
    emptyLine: string,
    all: { to: string; label: string },
    render: (item: T['items'][number]) => ReactNode,
  ) => (
    <section aria-label={title} className={styles.todo}>
      <h3>
        {title}
        {query.data && <span className={styles.count}> · {pick(query.data).total}</span>}
      </h3>
      <QueryContent query={query} empty={(data) => pick(data).total === 0} emptyLine={emptyLine}>
        {(data) => (
          <>
            <ul className={styles.list}>{pick(data).items.map((item) => render(item))}</ul>
            {pick(data).total > pick(data).items.length && (
              <p>
                <Link to={all.to}>
                  {all.label} ({pick(data).total})
                </Link>
              </p>
            )}
          </>
        )}
      </QueryContent>
    </section>
  );
  return (
    <section className={styles.panel} aria-labelledby="artisan-todo">
      <h2 id="artisan-todo">Việc cần làm</h2>
      {section(
        'Yêu cầu chờ chào giá',
        (data) => data.awaitingBid,
        'Không có lời mời đang chờ chào giá.',
        { to: '/quan-ly/yeu-cau-nhan-duoc', label: 'Xem tất cả yêu cầu' },
        (item) => (
          <li key={item.id}>
            <Link to={`/quan-ly/yeu-cau-nhan-duoc/${item.id}`}>{item.title}</Link>
            <p className={styles.meta}>
              {item.code}
              {item.quantity !== null && ` · ${quantity(item.quantity, item.unit)}`}
              {' · '}
              <strong>Hạn chào giá {dateTime(item.bidDeadline)}</strong>
            </p>
          </li>
        ),
      )}
      {section(
        'Phần việc cần bắt đầu hoặc giao',
        (data) => data.allocations,
        'Không có phần việc cần bắt đầu hoặc giao.',
        { to: '/quan-ly/phan-viec', label: 'Xem tất cả phần việc' },
        (item) => (
          <li key={item.id}>
            <Link to={`/quan-ly/phan-viec/${item.orderId}`}>{item.title}</Link>
            <p className={styles.meta}>
              {item.code} · {quantity(item.quantity, item.unit)} ·{' '}
              {item.status === 'pending' ? 'Cần bắt đầu' : 'Đang làm, cần giao'}
              {' · '}
              <strong>Hạn giao {date(item.committedOn)}</strong>
              {item.late && <span className={styles.danger}> · Trễ hạn</span>}
            </p>
          </li>
        ),
      )}
      {section(
        'Đề nghị nhận thêm số lượng',
        (data) => data.reallocations,
        'Không có đề nghị nhận thêm số lượng đang chờ.',
        { to: '/quan-ly/phan-viec#de-nghi', label: 'Xem tất cả đề nghị' },
        (item) => (
          <li key={item.id}>
            <Link to="/quan-ly/phan-viec#de-nghi">{item.requestTitle}</Link>
            <p className={styles.meta}>
              {item.requestCode} · BQL đề nghị bạn nhận thêm {quantity(item.quantity, item.unit)} ·{' '}
              <strong>Giao {date(item.committedOn)}</strong>
            </p>
          </li>
        ),
      )}
      {section(
        'Lô nháp chưa công bố',
        (data) => data.draftBatches,
        'Không có lô nháp chưa công bố.',
        { to: '/quan-ly/lo?trang-thai=draft', label: 'Xem tất cả lô nháp' },
        (item) => (
          <li key={item.id}>
            <Link to={`/quan-ly/lo/${item.id}`}>{item.name}</Link>
            <p className={styles.meta}>
              {item.code} · {item.productName} · Bắt đầu {date(item.startDate)} · Chưa công bố
            </p>
          </li>
        ),
      )}
    </section>
  );
}
