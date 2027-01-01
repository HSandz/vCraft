import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Icon } from '../../components/icons';
import { Sparkline } from '../../components/sparkline';
import { Empty, Skeleton, SkeletonCard, StatusPill } from '../../components/ui';
import { date, dateTime, unitName, vnDay } from '../../lib/format';
import { useSession } from '../auth/api';
import { QueryContent } from './layout';
import {
  jobLabels,
  jobKinds,
  jobDeadline,
  operationLink,
  partAmount,
  partTask,
} from './farm-overview-model';
import { useArtisanWorkOverview, type FarmOperation, type OverviewTile } from './work-items';
import rows from './admin-overview.module.css';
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

/** Một dòng việc: cả dòng là liên kết, gồm tên và mã, trạng thái, hạn. */
function TodoRow({
  to,
  title,
  meta,
  status,
  due,
  late,
}: {
  to: string;
  title: string;
  meta: ReactNode;
  status: ReactNode;
  due: ReactNode;
  late?: boolean;
}) {
  return (
    <li>
      <Link to={to} className={late ? rows.late : undefined}>
        <span className={rows.main}>
          <strong>{title}</strong>
          <small>{meta}</small>
        </span>
        <span>{status}</span>
        <span className={rows.age}>{due}</span>
        <Icon name="chevron" />
      </Link>
    </li>
  );
}

const countdownNote = (target: string | null | undefined) => {
  const countdown = deadlineCountdown(target);
  return (
    countdown && (
      <span className={countdown.urgent ? styles.deadlineUrgent : styles.deadlineHint}>
        {countdown.label}
      </span>
    )
  );
};

function TodoGroup({
  name,
  short,
  total,
  shown,
  all,
  allLabel,
  children,
}: {
  name: string;
  short: string;
  total: number;
  shown: number;
  all: string;
  allLabel: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={name} data-group={short}>
      <h3 className={rows.groupHead}>
        {name} <span>{total.toLocaleString('vi-VN')}</span>
      </h3>
      <ul className={`${rows.rows} ${rows.todoRows}`}>{children}</ul>
      {total > shown && (
        <p className={rows.more}>
          <Link to={all}>
            {allLabel} ({total})
          </Link>
        </p>
      )}
    </section>
  );
}

/** Một danh sách "Việc cần làm" của nhà vườn: lọc theo nhóm, ẩn nhóm rỗng. */
export function ArtisanTodo() {
  const user = useSession().data?.user;
  const { query } = useArtisanWorkOverview(user);
  const [params, setParams] = useSearchParams();
  const selected = params.get('viec') ?? '';
  const [expanded, setExpanded] = useState(false);
  function select(value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set('viec', value);
    else next.delete('viec');
    setParams(next, { preventScrollReset: true, replace: true });
    setExpanded(false);
  }

  return (
    <section className={rows.card} aria-labelledby="artisan-todo">
      <h2 id="artisan-todo" className={rows.cardTitle}>
        Việc cần làm
      </h2>
      <QueryContent
        query={query}
        skeleton={
          <div role="status" className={rows.cardBody}>
            <span className={styles.srOnly}>Đang tải dữ liệu…</span>
            <SkeletonCard lines={4} />
          </div>
        }
      >
        {(work) => {
          const jobs = work.operations ?? [];
          const waiting = jobs.filter((job) => job.state === 'waiting').length;
          const channel = (job: FarmOperation) =>
            job.state === 'waiting' ? 'Đang chờ' : jobKinds[job.kind];
          const route = selected === 'giao';
          const actionable = (job: FarmOperation) => job.state !== 'waiting' && job.kind !== 'tour';
          const chips = [
            ['Đơn sỉ', work.allocations.total + jobs.filter((j) => channel(j) === 'Đơn sỉ').length],
            ...['Đơn lẻ', 'Giao hàng', 'Tham quan'].map((kind) => [
              kind,
              jobs.filter((j) => channel(j) === kind).length,
            ]),
            ['Đang chờ', waiting],
            ['Chào giá', work.awaitingBid.total],
            ['Đề nghị', work.reallocations.total],
            ['Lô nháp', work.draftBatches.total],
          ].filter(([, count]) => Number(count) > 0) as [string, number][];
          const total = chips.reduce((sum, [, count]) => sum + count, 0);

          if (total === 0) {
            return (
              <Empty
                compact
                illustration={null}
                title="Mọi việc đã xong."
                action={{ label: 'Quản lý sản phẩm', to: '/quan-ly/san-pham' }}
              >
                Hiện không có đơn sỉ, đơn lẻ, lịch đón khách, chào giá hay lô nháp cần xử lý.
              </Empty>
            );
          }
          const current = route
            ? 'giao'
            : chips.some(([label]) => label === selected)
              ? selected
              : '';
          const on = (label: string) =>
            route ? label === 'Đơn sỉ' : !current || current === label;
          const filtered = jobs.filter((job) => (route ? actionable(job) : on(channel(job))));
          const visible = expanded ? filtered : filtered.slice(0, 6);
          const open = work.allocations.total + jobs.filter(actionable).length;

          return (
            <>
              <div className={rows.chips} role="group" aria-label="Lọc việc theo nhóm">
                {[['Tất cả', total] as const, ...chips].map(([label, count]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={(current || 'Tất cả') === label}
                    onClick={() => select(label === 'Tất cả' ? '' : label)}
                  >
                    {label} <span>{count.toLocaleString('vi-VN')}</span>
                  </button>
                ))}
              </div>
              {route && (
                <p className={rows.more}>
                  Cần giao · {open} việc{' '}
                  <button type="button" onClick={() => select('')}>
                    Bỏ lọc
                  </button>
                </p>
              )}
              {filtered.length > 0 && (
                <TodoGroup
                  name={current === 'Đang chờ' ? 'Đang chờ bên khác' : 'Đơn hàng và lịch hẹn'}
                  short="operations"
                  total={filtered.length}
                  shown={filtered.length}
                  all="/quan-ly"
                  allLabel="Tất cả"
                >
                  {visible.map((job) => (
                    <TodoRow
                      key={job.kind + job.id}
                      to={operationLink(job)}
                      title={job.title}
                      meta={`${jobKinds[job.kind]} · ${job.code}`}
                      late={job.state === 'issue' || (job.late && job.state !== 'waiting')}
                      status={
                        <StatusPill
                          status={
                            job.state === 'issue'
                              ? 'overdue'
                              : job.state === 'moving'
                                ? 'in_transit'
                                : 'pending'
                          }
                          label={jobLabels[job.action]}
                        />
                      }
                      due={<span>{jobDeadline(job)}</span>}
                    />
                  ))}
                  {filtered.length > 6 && (
                    <li>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setExpanded((old) => !old)}
                      >
                        {expanded ? 'Thu gọn' : `Xem thêm ${filtered.length - visible.length} việc`}
                      </button>
                    </li>
                  )}
                </TodoGroup>
              )}
              {on('Đơn sỉ') && work.allocations.items.length > 0 && (
                <TodoGroup
                  name="Phần việc cần bắt đầu hoặc giao"
                  short="work"
                  total={work.allocations.total}
                  shown={work.allocations.items.length}
                  all="/quan-ly/phan-viec"
                  allLabel="Xem tất cả phần việc"
                >
                  {work.allocations.items
                    .slice()
                    .sort(
                      (a, b) =>
                        Number(b.late) - Number(a.late) ||
                        a.committedOn.localeCompare(b.committedOn),
                    )
                    .map((item) => (
                      <TodoRow
                        key={item.id}
                        late={item.late}
                        to={`/quan-ly/phan-viec/${item.orderId}`}
                        title={item.title}
                        meta={`${item.code}, ${partAmount(item)}`}
                        status={<StatusPill status={item.status} label={partTask(item)} />}
                        due={
                          <>
                            <span>Hạn cam kết {date(item.committedOn)}</span>
                            {countdownNote(item.committedOn)}
                          </>
                        }
                      />
                    ))}
                </TodoGroup>
              )}
              {on('Chào giá') && work.awaitingBid.items.length > 0 && (
                <TodoGroup
                  name="Yêu cầu chờ chào giá"
                  short="bids"
                  total={work.awaitingBid.total}
                  shown={work.awaitingBid.items.length}
                  all="/quan-ly/yeu-cau-nhan-duoc"
                  allLabel="Xem tất cả yêu cầu"
                >
                  {work.awaitingBid.items.map((item) => (
                    <TodoRow
                      key={item.id}
                      to={`/quan-ly/yeu-cau-nhan-duoc/${item.id}`}
                      title={item.title}
                      meta={
                        item.quantity === null
                          ? item.code
                          : `${item.code}, ${quantity(item.quantity, item.unit)}`
                      }
                      status={<StatusPill status="bidding" label="Chờ chào giá" />}
                      due={
                        <>
                          <span>Hạn chào giá {dateTime(item.bidDeadline)}</span>
                          {countdownNote(item.bidDeadline)}
                        </>
                      }
                    />
                  ))}
                </TodoGroup>
              )}
              {on('Đề nghị') && work.reallocations.items.length > 0 && (
                <TodoGroup
                  name="Đề nghị nhận thêm số lượng"
                  short="proposals"
                  total={work.reallocations.total}
                  shown={work.reallocations.items.length}
                  all="/quan-ly/phan-viec#de-nghi"
                  allLabel="Xem tất cả đề nghị"
                >
                  {work.reallocations.items.map((item) => (
                    <TodoRow
                      key={item.id}
                      to="/quan-ly/phan-viec#de-nghi"
                      title={item.requestTitle}
                      meta={`${item.requestCode}, BQL đề nghị bạn nhận thêm ${quantity(item.quantity, item.unit)}`}
                      status={<StatusPill status="pending_artisan" label="Chờ bạn xác nhận" />}
                      due={<span>Giao {date(item.committedOn)}</span>}
                    />
                  ))}
                </TodoGroup>
              )}
              {on('Lô nháp') && work.draftBatches.items.length > 0 && (
                <TodoGroup
                  name="Lô nháp chưa công bố"
                  short="drafts"
                  total={work.draftBatches.total}
                  shown={work.draftBatches.items.length}
                  all="/quan-ly/lo?trang-thai=draft"
                  allLabel="Xem tất cả lô nháp"
                >
                  {work.draftBatches.items.map((item) => (
                    <TodoRow
                      key={item.id}
                      to={`/quan-ly/lo/${item.id}`}
                      title={item.name}
                      meta={`${item.code}, ${item.productName}`}
                      status={<StatusPill status="draft" label="Chưa công bố" />}
                      due={<span>Bắt đầu {date(item.startDate)}</span>}
                    />
                  ))}
                </TodoGroup>
              )}
            </>
          );
        }}
      </QueryContent>
    </section>
  );
}
