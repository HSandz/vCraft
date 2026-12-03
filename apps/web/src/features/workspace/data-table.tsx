import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { EmptyState } from '../../components/empty-state';
import type { IconName } from '../../components/icons';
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

/**
 * Bảng dữ liệu khu làm việc: đầu bảng dính dưới header, số căn phải, một liên kết mỗi dòng, thao tác
 * theo dòng ở cuối và xếp thành thẻ khi vùng chứa hẹp hơn 640 px. Vai trò ARIA được ghi rõ vì đổi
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
  emptyTitle?: string;
  emptyText?: ReactNode;
  emptyIcon?: IconName;
  emptyAction?: ReactNode;
}) {
  if (loading) return <TableSkeleton columns={columns.length} />;
  if (!rows.length)
    return (
      <EmptyState title={emptyTitle} icon={emptyIcon} action={emptyAction}>
        {emptyText}
      </EmptyState>
    );
  return (
    <div className={styles.wrapper} role="region" aria-label={label}>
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
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row) => {
            const href = rowHref?.(row);
            const tone = rowTone?.(row);
            return (
              <tr
                key={rowKey(row)}
                role="row"
                className={
                  tone === 'turn' ? styles.turn : tone === 'late' ? styles.late : undefined
                }
              >
                {columns.map((column) =>
                  column.title ? (
                    <th key={column.key} role="rowheader" scope="row" className={styles.titleCell}>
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
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function TableSkeleton({ columns = 4, rows = 4 }: { columns?: number; rows?: number }) {
  return (
    <div className={styles.skeleton} role="status">
      <span className={styles.srOnly}>Đang tải dữ liệu…</span>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} aria-hidden="true">
          {Array.from({ length: Math.min(columns, 5) }, (_, column) => (
            <span key={column} />
          ))}
        </div>
      ))}
    </div>
  );
}
