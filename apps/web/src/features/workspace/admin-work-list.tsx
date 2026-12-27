import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icons';
import { date } from '../../lib/format';
import type { AdminWorkGroupKey, AdminWorkGroupView } from './work-items';
import styles from './admin-overview.module.css';

/** Chip lọc gom các nhóm của API theo mục xử lý; `type` là nhãn đứng đầu mỗi dòng. */
const CATEGORIES: Record<AdminWorkGroupKey, { category: string; type: string }> = {
  lateOrders: { category: 'Đơn trễ hạn', type: 'Đơn trễ hạn' },
  coordination: { category: 'Điều phối', type: 'Cần điều phối' },
  pendingArtisans: { category: 'Hồ sơ vườn', type: 'Hồ sơ vườn' },
  changeRequests: { category: 'Hồ sơ vườn', type: 'Sửa hồ sơ' },
  complaints: { category: 'Khiếu nại', type: 'Phản ánh' },
  disputes: { category: 'Khiếu nại', type: 'Khiếu nại sỉ' },
  retailDisputes: { category: 'Khiếu nại', type: 'Khiếu nại lẻ' },
  tourReports: { category: 'Khiếu nại', type: 'Vé tham quan' },
  settlements: { category: 'Khiếu nại', type: 'Quyết toán sỉ' },
  retailSettlements: { category: 'Khiếu nại', type: 'Quyết toán lẻ' },
  receipts: { category: 'Tài chính', type: 'Biên lai' },
  refunds: { category: 'Tài chính', type: 'Hoàn tiền' },
  payouts: { category: 'Tài chính', type: 'Rút tiền' },
};
const ALL = 'Tất cả';

/**
 * Một danh sách việc cho mọi nhóm, việc trễ hạn đứng trước; cả dòng là một liên kết.
 * Loại bỏ các mục đã hiển thị ở khối "Cần xử lý trước" để mỗi việc chỉ xuất hiện một lần (OPS-11).
 */
export function AdminWorkList({
  groups,
  excludeKeys,
}: {
  groups: AdminWorkGroupView[];
  excludeKeys?: ReadonlySet<string>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState(ALL);

  // Loại bỏ các mục đã xuất hiện ở khối ưu tiên đầu trang (không lặp cùng một đơn trễ hạn).
  const filteredGroups = excludeKeys?.size
    ? groups
        .map((group) => {
          const items = group.items.filter((item) => !excludeKeys.has(item.key));
          const removed = group.items.length - items.length;
          return { ...group, items, total: Math.max(0, group.total - removed) };
        })
        .filter((group) => group.items.length > 0)
    : groups;

  const chips = new Map<string, number>();
  for (const group of filteredGroups) {
    const { category } = CATEGORIES[group.key];
    chips.set(category, (chips.get(category) ?? 0) + group.total);
  }
  // Chỉ hiển thị hàng chip lọc khi có từ 2 nhóm việc khác nhau trở lên (OPS-11).
  const showChips = chips.size > 1;
  // Nhóm đang chọn có thể hết việc sau khi dữ liệu làm mới.
  const current = showChips && chips.has(selected) ? selected : ALL;
  const shown = filteredGroups.filter(
    (group) => current === ALL || CATEGORIES[group.key].category === current,
  );
  const rows = shown
    .flatMap((group) => group.items.map((item) => ({ ...item, group: group.key })))
    .sort((a, b) => Number(b.late) - Number(a.late));
  // Dưới "Tất cả" chỉ nhóm bị cắt bớt cần lối sang danh sách đầy đủ; khi đã chọn một chip thì luôn có.
  const visible = expanded ? rows : rows.slice(0, 6);
  const count = shown.reduce((sum, group) => sum + group.total, 0);
  const more = shown.filter((group) => current !== ALL || group.total > group.items.length);
  const total = filteredGroups.reduce((sum, group) => sum + group.total, 0);

  if (!filteredGroups.length) {
    return (
      <p className={styles.quiet}>
        Các việc khẩn nhất đã được đưa lên mục “Cần xử lý trước” ở đầu trang.
      </p>
    );
  }

  return (
    <>
      {showChips && (
        <div className={styles.chips} role="group" aria-label="Lọc việc theo nhóm">
          {[[ALL, total] as const, ...chips].map(([label, chipCount]) => (
            <button
              key={label}
              type="button"
              aria-pressed={current === label}
              onClick={() => {
                setSelected(label);
                setExpanded(false);
              }}
            >
              {label} <span>{chipCount.toLocaleString('vi-VN')}</span>
            </button>
          ))}
        </div>
      )}
      <div role="region" aria-label={current === ALL ? 'Tất cả việc' : current}>
        <ul className={styles.rows}>
          {visible.map((row) => (
            <li key={row.key}>
              <Link to={row.to} className={row.late ? styles.late : undefined}>
                <span className={styles.type}>{CATEGORIES[row.group].type}</span>
                <span className={styles.main}>
                  <strong>{row.title}</strong>
                  <small>
                    {[
                      row.meta?.replaceAll(' · ', ', '),
                      row.dueDay &&
                        !row.late &&
                        `${row.group === 'coordination' ? 'cần giao' : 'hạn'} ${date(row.dueDay)}`,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </small>
                </span>
                <span className={styles.age}>{row.rightTop}</span>
                <Icon name="chevron" />
              </Link>
            </li>
          ))}
        </ul>
        <div className={styles.listEnd}>
          <span>
            Đang hiển thị {visible.length}/{count.toLocaleString('vi-VN')} việc đang chờ
          </span>
          {rows.length > 6 && (
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Thu gọn' : `Xem thêm ${rows.length - 6} việc`}
            </button>
          )}
        </div>
      </div>
      {more.length > 0 && (
        <p className={styles.more}>
          {more.map((group) => (
            <span key={group.key}>
              {(more.length > 1 || current === ALL) && <span>{group.label}</span>}
              <Link to={group.all}>Xem tất cả ({group.total.toLocaleString('vi-VN')})</Link>
            </span>
          ))}
        </p>
      )}
    </>
  );
}
