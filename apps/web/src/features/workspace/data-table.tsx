import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { EmptyState } from '../../components/empty-state';
import { Icon, type IconName } from '../../components/icons';
import { Pagination, SkeletonTable } from '../../components/ui';
import styles from './data-table.module.css';

export interface Column<T> {
  key: string;
  /** Mã và ngày giờ: không cho trình duyệt gãy dòng giữa chuỗi. */
  nowrap?: boolean;
  header: string;
  cell: (row: T) => ReactNode;
  /** Số, tiền, ngày: căn phải với chữ số đều cột. */
  numeric?: boolean;
  /** Cột định danh của dòng: là tiêu đề dòng, mang liên kết `rowHref` và thành đầu thẻ trên màn hình hẹp. */
  title?: boolean;
  /** Bỏ nhãn cột khi xếp thẻ (ví dụ cột trạng thái tự đọc được). */
  bare?: boolean;
}

/** Cột số đã không xuống dòng sẵn; `nowrap` dành cho mã và ngày giờ căn trái. */
function columnClass<T>(column: Column<T>) {
  if (column.numeric) return styles.numeric;
  return column.nowrap ? styles.nowrap : undefined;
}

function shouldIgnoreRowClick(event: MouseEvent<HTMLTableRowElement>): boolean {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return true;
  }
  const target = event.target as HTMLElement | null;
  if (target?.closest('a, button, input, select, textarea, label, [role="button"]')) return true;
  const selection = window.getSelection?.()?.toString();
  return Boolean(selection);
}

/**
 * Bảng dữ liệu khu làm việc: đầu bảng dính dưới header, số căn phải, một liên kết mỗi dòng, thao tác
 * theo dòng ở cuối. Chuyển dòng khi không đủ chỗ cho dữ liệu thực. Vai trò ARIA được ghi rõ vì đổi
 * `display` trong chế độ thẻ làm một số trình duyệt mất ngữ nghĩa bảng.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  rowHref,
  rowActions,
  actionsBelow = false,
  rowTone,
  loading = false,
  pageSize,
  emptyTitle = 'Chưa có dữ liệu',
  emptyText,
  emptyIcon,
  emptyAction,
}: {
  /** Tên bảng cho trình đọc màn hình. */
  label: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  rowHref?: (row: T) => string | undefined;
  rowActions?: (row: T) => ReactNode;
  /** Thao tác là nút có chữ: xếp chồng ở cột cuối, và đứng cuối thẻ trên màn hình hẹp. */
  actionsBelow?: boolean;
  /** Đánh dấu dòng đến lượt người xem hoặc trễ hạn. */
  rowTone?: (row: T) => 'turn' | 'late' | undefined;
  loading?: boolean;
  /**
   * Chia trang ngay trên trình duyệt cho danh sách API trả về một lần. Danh sách có bộ lọc thì đặt `key`
   * theo bộ lọc để về trang đầu khi đổi lọc.
   */
  pageSize?: number;
  emptyTitle?: string;
  emptyText?: ReactNode;
  emptyIcon?: IconName;
  emptyAction?: ReactNode;
}) {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const wrapper = useRef<HTMLDivElement>(null);

  // Cùng số cột nhưng mã, giá và nút thao tác có độ dài rất khác nhau.
  // Đo lại khi đổi dữ liệu, tải xong phông hoặc thay đổi chiều rộng (kể cả thu thanh bên).
  useLayoutEffect(() => {
    const frame = wrapper.current;
    const table = frame?.querySelector('table');
    if (!frame || !table) return;
    let width = 0;
    const measure = () => {
      width = frame.clientWidth;
      if (width < 640) {
        frame.setAttribute('data-stacked', '');
        return;
      }
      frame.removeAttribute('data-stacked');
      if (table.scrollWidth > width + 1) frame.setAttribute('data-stacked', '');
    };
    measure();
    // Xếp thẻ làm đổi chiều cao của chính khung đang được theo dõi. Đợi lượt vẽ
    // kế tiếp để không phát sinh vòng lặp ResizeObserver khi thay đổi chiều rộng.
    let pending: number | undefined;
    const observer = new ResizeObserver(() => {
      if (pending !== undefined || frame.clientWidth === width) return;
      pending = requestAnimationFrame(() => {
        pending = undefined;
        if (frame.clientWidth !== width) measure();
      });
    });
    observer.observe(frame);
    document.fonts.addEventListener('loadingdone', measure);
    return () => {
      observer.disconnect();
      if (pending !== undefined) cancelAnimationFrame(pending);
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [rows, columns, page, loading, rowActions, pageSize]);

  if (loading) return <TableSkeleton columns={columns.length} />;
  if (!rows.length)
    return (
      <EmptyState title={emptyTitle} icon={emptyIcon} action={emptyAction}>
        {emptyText}
      </EmptyState>
    );
  const showChevron = Boolean(rowHref && !rowActions);
  // Danh sách có thể ngắn lại sau khi làm mới dữ liệu.
  const current = pageSize ? Math.min(page, Math.ceil(rows.length / pageSize)) : 1;
  const visible = pageSize ? rows.slice((current - 1) * pageSize, current * pageSize) : rows;
  const table = (
    <div ref={wrapper} className={styles.wrapper} role="region" aria-label={label}>
      <table className={styles.table} role="table" aria-label={label}>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((column) => (
              <th key={column.key} role="columnheader" scope="col" className={columnClass(column)}>
                {column.header}
              </th>
            ))}
            {rowActions && (
              <th role="columnheader" scope="col" className={styles.actionHead}>
                <span className={styles.srOnly}>Thao tác</span>
              </th>
            )}
            {showChevron && (
              <th role="columnheader" scope="col" className={styles.chevronHead}>
                <span className={styles.srOnly}>Chi tiết</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {visible.map((row) => {
            const href = rowHref?.(row);
            const tone = rowTone?.(row);
            const rowClass = [
              tone === 'turn' ? styles.turn : tone === 'late' ? styles.late : '',
              href ? styles.clickableRow : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <tr
                key={rowKey(row)}
                role="row"
                className={rowClass || undefined}
                onClick={
                  href
                    ? (event) => {
                        if (!shouldIgnoreRowClick(event)) void navigate(href);
                      }
                    : undefined
                }
              >
                {columns.map((column) =>
                  column.title ? (
                    <th
                      key={column.key}
                      role="rowheader"
                      scope="row"
                      className={`${styles.titleCell} ${column.nowrap ? styles.nowrap : ''}`}
                    >
                      {href ? (
                        <Link to={href} className={styles.rowLink}>
                          {column.cell(row)}
                        </Link>
                      ) : (
                        column.cell(row)
                      )}
                    </th>
                  ) : (
                    <td
                      key={column.key}
                      role="cell"
                      data-label={column.bare ? undefined : column.header}
                      className={columnClass(column)}
                    >
                      {column.cell(row)}
                    </td>
                  ),
                )}
                {rowActions && (
                  <td role="cell" className={actionsBelow ? styles.actionStack : styles.actionCell}>
                    {actionsBelow ? <div>{rowActions(row)}</div> : rowActions(row)}
                  </td>
                )}
                {showChevron && (
                  <td role="cell" className={styles.chevronCell} aria-hidden="true">
                    {href && (
                      <span className={styles.rowChevron}>
                        <Icon name="chevron" />
                      </span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  if (!pageSize || rows.length <= pageSize) return table;
  return (
    <>
      {table}
      <Pagination
        total={rows.length}
        size={pageSize}
        page={current}
        onPage={(next) => {
          setPage(next);
          wrapper.current?.scrollIntoView({ block: 'start' });
        }}
      />
    </>
  );
}

export function TableSkeleton({ columns = 4, rows = 4 }: { columns?: number; rows?: number }) {
  return <SkeletonTable columns={columns} rows={rows} />;
}
