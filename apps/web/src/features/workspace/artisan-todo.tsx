import { Link } from 'react-router';
import { Icon } from '../../components/icons';
import { Sparkline } from '../../components/sparkline';
import { Empty, ListRow, Skeleton, SkeletonCard, StatusPill } from '../../components/ui';
import { date, dateTime, unitName, vnDay } from '../../lib/format';
import { useSession } from '../auth/api';
import { QueryContent } from './layout';
import { useArtisanWorkOverview, type OverviewTile } from './work-items';
import styles from './workspace.module.css';

export type { OverviewTile };

export function OverviewTileRow({ tiles }: { tiles: OverviewTile[] }) {
  if (tiles.length === 0) return null;

  const allPending = tiles.every((t) => t.count === null && !t.value && !t.error);
  if (allPending) {
    return (
      <ul className={styles.tileGrid} aria-label="Đang tải tóm tắt công việc" aria-busy="true">
        {tiles.map((tile) => (
          <li key={tile.label} className={styles.tileSkeleton}>
            <Skeleton width="55%" height={13} />
            <Skeleton width="38%" height={30} />
          </li>
        ))}
      </ul>
    );
  }

  const countable = tiles.filter((t) => t.count !== null || t.error);
  const visible = tiles.filter((t) => t.error || Boolean(t.value) || (t.count ?? 0) > 0);
  const allCountableZero =
    countable.length > 0 && countable.every((t) => !t.error && t.count === 0);

  if (visible.length === 0) {
    return (
      <div className={styles.allDoneBanner} role="status">
        <Icon name="checkCircle" />
        <span>Mọi thứ đã xong — hiện không có mục nào đang chờ xử lý.</span>
      </div>
    );
  }

  return (
    <>
      {allCountableZero && (
        <div className={styles.allDoneBanner} role="status">
          <Icon name="checkCircle" />
          <span>Mọi thứ đã xong — hiện không có việc nào đang chờ xử lý.</span>
        </div>
      )}
      <ul className={styles.tileGrid} aria-label="Tóm tắt công việc">
        {visible.map((tile) => {
          const hasCount = !tile.error && (tile.count ?? 0) > 0;
          const toneClass = tile.error
            ? styles.tileError
            : tile.tone === 'danger' && hasCount
              ? styles.tileDanger
              : tile.tone === 'accent' && hasCount
                ? styles.tileAccent
                : '';
          const body = (
            <>
              <div className={styles.tileHead}>
                <span className={styles.tileLabel}>{tile.label}</span>
                <span className={styles.tileIcon} aria-hidden="true">
                  <Icon name={tile.icon} />
                </span>
              </div>
              <div className={styles.tileValueRow}>
                <strong className={tile.value ? styles.tileValue : styles.tileCount}>
                  {tile.error ? (
                    <>
                      <span aria-hidden="true">–</span>
                      <span className={styles.srOnly}>Không tải được</span>
                    </>
                  ) : tile.value ? (
                    tile.value
                  ) : tile.count === null ? (
                    <span aria-hidden="true">—</span>
                  ) : (
                    tile.count.toLocaleString('vi-VN')
                  )}
                </strong>
                {tile.delta && <span className={styles.tileDelta}>{tile.delta.text}</span>}
              </div>
              {tile.hint && <span className={styles.tileHint}>{tile.hint}</span>}
              {tile.sparkline && !tile.error && <Sparkline values={tile.sparkline} />}
            </>
          );
          const className = `${styles.tile} ${toneClass}`.trim();
          return (
            <li key={tile.label}>
              {!tile.to ? (
                <div className={className}>{body}</div>
              ) : tile.to.startsWith('#') ? (
                // Mốc trong trang dùng liên kết thường để trình duyệt tự cuộn và đặt điểm đọc.
                <a href={tile.to} className={className}>
                  {body}
                </a>
              ) : (
                <Link to={tile.to} className={className}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const quantity = (value: number | null, unit: string | null) =>
  value === null ? '' : `${value.toLocaleString('vi-VN')} ${unitName[unit ?? ''] ?? ''}`.trim();

function deadlineCountdown(
  target: string | null | undefined,
): { label: string; urgent: boolean } | null {
  if (!target) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(target)) {
    const todayIso = vnDay(new Date());
    const diffDays = Math.round(
      (Date.parse(target + 'T00:00:00Z') - Date.parse(todayIso + 'T00:00:00Z')) / 86_400_000,
    );
    if (diffDays < 0) return { label: `Quá hạn ${Math.abs(diffDays)} ngày`, urgent: true };
    if (diffDays === 0) return { label: 'Hạn hôm nay', urgent: true };
    if (diffDays <= 2) return { label: `Còn ${diffDays} ngày`, urgent: true };
    return { label: `Còn ${diffDays} ngày`, urgent: false };
  }
  const diffMs = Date.parse(target) - Date.now();
  if (Number.isNaN(diffMs)) return null;
  if (diffMs <= 0) return { label: 'Đã hết hạn', urgent: true };
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 24) return { label: hours < 1 ? 'Còn dưới 1 giờ' : `Còn ${hours} giờ`, urgent: true };
  const days = Math.ceil(hours / 24);
  return { label: `Còn ${days} ngày`, urgent: days <= 2 };
}

/**
 * Bảng "Việc cần làm" ở tổng quan nhà vườn: thẻ tóm tắt số lượng ở đầu trang, ẩn nhóm rỗng,
 * và hiện một dòng gọn khi mọi việc đã xong.
 */
export function ArtisanTodo() {
  const user = useSession().data?.user;
  const { query, tiles } = useArtisanWorkOverview(user);

  return (
    <>
      <OverviewTileRow tiles={tiles} />
      <section className={styles.panel} aria-labelledby="artisan-todo">
        <h2 id="artisan-todo">Việc cần làm</h2>
        <QueryContent
          query={query}
          skeleton={
            <div role="status">
              <span className={styles.srOnly}>Đang tải dữ liệu…</span>
              <SkeletonCard lines={4} />
            </div>
          }
        >
          {(work) => {
            const totalTodo =
              work.awaitingBid.total +
              work.allocations.total +
              work.reallocations.total +
              work.draftBatches.total;

            if (totalTodo === 0) {
              return (
                <Empty
                  compact
                  illustration="seedling-tray"
                  title="Mọi việc đã xong."
                  action={{ label: 'Quản lý sản phẩm', to: '/quan-ly/san-pham' }}
                >
                  Hiện không có yêu cầu chào giá, phần việc hay lô nháp nào đang chờ xử lý.
                </Empty>
              );
            }

            return (
              <>
                {work.allocations.items.length > 0 && (
                  <section aria-label="Phần việc cần bắt đầu hoặc giao" className={styles.todo}>
                    <h3>
                      Phần việc cần bắt đầu hoặc giao
                      <span className={styles.count}> · {work.allocations.total}</span>
                    </h3>
                    <ul className={styles.rowList}>
                      {work.allocations.items
                        .slice()
                        .sort(
                          (a, b) =>
                            Number(b.late) - Number(a.late) ||
                            a.committedOn.localeCompare(b.committedOn),
                        )
                        .map((item) => {
                          const countdown = deadlineCountdown(item.committedOn);
                          return (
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
                                  {countdown && (
                                    <span
                                      className={
                                        countdown.urgent
                                          ? styles.deadlineUrgent
                                          : styles.deadlineHint
                                      }
                                    >
                                      {countdown.label}
                                    </span>
                                  )}
                                </span>
                              }
                            />
                          );
                        })}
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

                {work.awaitingBid.items.length > 0 && (
                  <section aria-label="Yêu cầu chờ chào giá" className={styles.todo}>
                    <h3>
                      Yêu cầu chờ chào giá
                      <span className={styles.count}> · {work.awaitingBid.total}</span>
                    </h3>
                    <ul className={styles.rowList}>
                      {work.awaitingBid.items.map((item) => {
                        const countdown = deadlineCountdown(item.bidDeadline);
                        return (
                          <ListRow
                            key={item.id}
                            to={`/quan-ly/yeu-cau-nhan-duoc/${item.id}`}
                            title={item.title}
                            meta={
                              <>
                                {item.code}
                                {item.quantity !== null &&
                                  ` · ${quantity(item.quantity, item.unit)}`}
                              </>
                            }
                            statuses={<StatusPill status="bidding" label="Chờ chào giá" />}
                            right={
                              <span>
                                <strong>Hạn chào giá</strong> {dateTime(item.bidDeadline)}
                                {countdown && (
                                  <span
                                    className={
                                      countdown.urgent ? styles.deadlineUrgent : styles.deadlineHint
                                    }
                                  >
                                    {countdown.label}
                                  </span>
                                )}
                              </span>
                            }
                          />
                        );
                      })}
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
