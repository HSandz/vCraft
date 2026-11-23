import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Icon, type IconName } from '../../components/icons';
import { ListRow, StatusPill } from '../../components/ui';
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

export interface OverviewTile {
  label: string;
  count: number | null;
  error?: boolean;
  to: string;
  icon: IconName;
  tone?: 'danger' | 'accent';
}

export function OverviewTileRow({ tiles }: { tiles: OverviewTile[] }) {
  return (
    <ul className={styles.tileGrid} aria-label="Tóm tắt công việc">
      {tiles.map((tile) => {
        const hasCount = !tile.error && (tile.count ?? 0) > 0;
        const toneClass = tile.error
          ? styles.tileError
          : tile.tone === 'danger' && hasCount
            ? styles.tileDanger
            : tile.tone === 'accent' && hasCount
              ? styles.tileAccent
              : '';
        return (
          <li key={tile.label}>
            <Link to={tile.to} className={`${styles.tile} ${toneClass}`.trim()}>
              <div className={styles.tileHead}>
                <span className={styles.tileLabel}>{tile.label}</span>
                <span className={styles.tileIcon} aria-hidden="true">
                  <Icon name={tile.icon} />
                </span>
              </div>
              <strong className={styles.tileCount}>
                {tile.error ? (
                  <>
                    <span aria-hidden="true">–</span>
                    <span className={styles.srOnly}>Không tải được</span>
                  </>
                ) : tile.count === null ? (
                  <span aria-hidden="true">—</span>
                ) : (
                  tile.count.toLocaleString('vi-VN')
                )}
              </strong>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const quantity = (value: number | null, unit: string | null) =>
  value === null ? '' : `${value.toLocaleString('vi-VN')} ${unitName[unit ?? ''] ?? ''}`.trim();

/**
 * Bảng "Việc cần làm" ở tổng quan nhà vườn: thẻ tóm tắt số lượng ở đầu trang, ẩn nhóm rỗng,
 * và hiện một dòng gọn khi mọi việc đã xong.
 */
export function ArtisanTodo() {
  const userId = useSession().data?.user?.id;
  const query = useQuery({
    queryKey: ['overview', userId, 'work'],
    queryFn: ({ signal }) => apiFetch<Work>('/api/my/work', { signal }),
    staleTime: 20_000,
  });

  const data = query.data;
  const isError = query.isError;
  const tiles: OverviewTile[] = [
    {
      label: 'Chờ chào giá',
      count: !isError && data ? data.awaitingBid.total : null,
      error: isError,
      to: '/quan-ly/yeu-cau-nhan-duoc',
      icon: 'fileText',
      tone: 'accent',
    },
    {
      label: 'Cần giao',
      count: !isError && data ? data.allocations.total : null,
      error: isError,
      to: '/quan-ly/phan-viec',
      icon: 'package',
    },
    {
      label: 'Đề nghị chờ',
      count: !isError && data ? data.reallocations.total : null,
      error: isError,
      to: '/quan-ly/phan-viec#de-nghi',
      icon: 'bell',
      tone: 'accent',
    },
    {
      label: 'Lô nháp',
      count: !isError && data ? data.draftBatches.total : null,
      error: isError,
      to: '/quan-ly/lo?trang-thai=draft',
      icon: 'qrCode',
    },
  ];

  return (
    <>
      <OverviewTileRow tiles={tiles} />
      <section className={styles.panel} aria-labelledby="artisan-todo">
        <h2 id="artisan-todo">Việc cần làm</h2>
        <QueryContent query={query}>
          {(work) => {
            const totalTodo =
              work.awaitingBid.total +
              work.allocations.total +
              work.reallocations.total +
              work.draftBatches.total;

            if (totalTodo === 0) {
              return <p className={styles.allDone}>Mọi việc đã xong.</p>;
            }

            return (
              <>
                {work.awaitingBid.items.length > 0 && (
                  <section aria-label="Yêu cầu chờ chào giá" className={styles.todo}>
                    <h3>
                      Yêu cầu chờ chào giá
                      <span className={styles.count}> · {work.awaitingBid.total}</span>
                    </h3>
                    <ul className={styles.rowList}>
                      {work.awaitingBid.items.map((item) => (
                        <ListRow
                          key={item.id}
                          to={`/quan-ly/yeu-cau-nhan-duoc/${item.id}`}
                          title={item.title}
                          meta={
                            <>
                              {item.code}
                              {item.quantity !== null && ` · ${quantity(item.quantity, item.unit)}`}
                            </>
                          }
                          statuses={<StatusPill status="bidding" label="Chờ chào giá" />}
                          right={
                            <span>
                              <strong>Hạn chào giá</strong> {dateTime(item.bidDeadline)}
                            </span>
                          }
                        />
                      ))}
                    </ul>
                    {work.awaitingBid.total > work.awaitingBid.items.length && (
                      <p className={styles.todoMore}>
                        <Link to="/quan-ly/yeu-cau-nhan-duoc">
                          Xem tất cả yêu cầu ({work.awaitingBid.total})
                        </Link>
                      </p>
                    )}
                  </section>
                )}

                {work.allocations.items.length > 0 && (
                  <section aria-label="Phần việc cần bắt đầu hoặc giao" className={styles.todo}>
                    <h3>
                      Phần việc cần bắt đầu hoặc giao
                      <span className={styles.count}> · {work.allocations.total}</span>
                    </h3>
                    <ul className={styles.rowList}>
                      {work.allocations.items.map((item) => (
                        <ListRow
                          key={item.id}
                          accent={item.late ? 'late' : undefined}
                          to={`/quan-ly/phan-viec/${item.orderId}`}
                          title={item.title}
                          meta={
                            <>
                              {item.code} · {quantity(item.quantity, item.unit)}
                            </>
                          }
                          statuses={
                            <StatusPill
                              status={item.status}
                              label={
                                item.status === 'pending' ? 'Cần bắt đầu' : 'Đang làm, cần giao'
                              }
                            />
                          }
                          right={
                            <span>
                              <strong>Hạn giao</strong> {date(item.committedOn)}
                            </span>
                          }
                        />
                      ))}
                    </ul>
                    {work.allocations.total > work.allocations.items.length && (
                      <p className={styles.todoMore}>
                        <Link to="/quan-ly/phan-viec">
                          Xem tất cả phần việc ({work.allocations.total})
                        </Link>
                      </p>
                    )}
                  </section>
                )}

                {work.reallocations.items.length > 0 && (
                  <section aria-label="Đề nghị nhận thêm số lượng" className={styles.todo}>
                    <h3>
                      Đề nghị nhận thêm số lượng
                      <span className={styles.count}> · {work.reallocations.total}</span>
                    </h3>
                    <ul className={styles.rowList}>
                      {work.reallocations.items.map((item) => (
                        <ListRow
                          key={item.id}
                          accent="turn"
                          to="/quan-ly/phan-viec#de-nghi"
                          title={item.requestTitle}
                          meta={
                            <>
                              {item.requestCode} · BQL đề nghị bạn nhận thêm{' '}
                              {quantity(item.quantity, item.unit)}
                            </>
                          }
                          statuses={
                            <StatusPill status="pending_artisan" label="Chờ bạn xác nhận" />
                          }
                          right={
                            <span>
                              <strong>Giao</strong> {date(item.committedOn)}
                            </span>
                          }
                        />
                      ))}
                    </ul>
                    {work.reallocations.total > work.reallocations.items.length && (
                      <p className={styles.todoMore}>
                        <Link to="/quan-ly/phan-viec#de-nghi">
                          Xem tất cả đề nghị ({work.reallocations.total})
                        </Link>
                      </p>
                    )}
                  </section>
                )}

                {work.draftBatches.items.length > 0 && (
                  <section aria-label="Lô nháp chưa công bố" className={styles.todo}>
                    <h3>
                      Lô nháp chưa công bố
                      <span className={styles.count}> · {work.draftBatches.total}</span>
                    </h3>
                    <ul className={styles.rowList}>
                      {work.draftBatches.items.map((item) => (
                        <ListRow
                          key={item.id}
                          to={`/quan-ly/lo/${item.id}`}
                          title={item.name}
                          meta={
                            <>
                              {item.code} · {item.productName}
                            </>
                          }
                          statuses={<StatusPill status="draft" label="Chưa công bố" />}
                          right={
                            <span>
                              <strong>Bắt đầu</strong> {date(item.startDate)}
                            </span>
                          }
                        />
                      ))}
                    </ul>
                    {work.draftBatches.total > work.draftBatches.items.length && (
                      <p className={styles.todoMore}>
                        <Link to="/quan-ly/lo?trang-thai=draft">
                          Xem tất cả lô nháp ({work.draftBatches.total})
                        </Link>
                      </p>
                    )}
                  </section>
                )}
              </>
            );
          }}
        </QueryContent>
      </section>
    </>
  );
}
