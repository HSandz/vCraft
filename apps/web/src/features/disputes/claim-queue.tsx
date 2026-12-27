import { useState } from 'react';
import { Segmented, StatusPill } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { useSession } from '../auth/api';
import { CopyOrderCode, retailCodeLabel } from '../retail/order-code';
import { DataTable } from '../workspace/data-table';
import { claimPriorityTime, claimTurn, type ClaimSide } from './claim-priority';
import styles from './claim-sections.module.css';

interface QueueRow {
  id: string;
  code: string;
  status: string;
  createdAt: string;
  farmName: string;
  buyerName: string;
  issue: string;
  vendorResponseDueAt: string | null;
  replacementDueAt?: string | null;
}

/** Tín hiệu ưu tiên theo bên đang xem. Quyền thao tác thực tế do API kiểm tra trên hồ sơ. */
export function ClaimQueue({
  rows,
  retail = false,
  prefix,
  label,
  side,
  states,
}: {
  rows: QueueRow[];
  retail?: boolean;
  prefix: string;
  label: string;
  side: ClaimSide;
  states: Record<string, string>;
}) {
  const [onlyTurn, setOnlyTurn] = useState(false);
  const user = useSession().data?.user;
  const turn = (row: QueueRow) => claimTurn(row, side, user?.role, !!user?.farm?.isOwner);
  const priority = rows.filter(turn).sort((a, b) => claimPriorityTime(a) - claimPriorityTime(b));
  const others = rows.filter((row) => !turn(row));
  const who = side === 'farm' ? 'Chờ vườn' : 'Cần xử lý';
  return (
    <>
      {!!rows.length && (
        <div className={styles.queueFilters}>
          <Segmented
            label={`Lọc ${label.toLowerCase()}`}
            value={onlyTurn ? 'priority' : 'all'}
            onChange={(value) => setOnlyTurn(value === 'priority')}
            options={[
              { value: 'all', label: `Tất cả · ${rows.length}` },
              { value: 'priority', label: `${who} · ${priority.length}` },
            ]}
          />
        </div>
      )}
      <DataTable
        key={String(onlyTurn)}
        label={label}
        pageSize={15}
        rows={onlyTurn ? priority : [...priority, ...others]}
        rowKey={(row) => row.id}
        rowHref={(row) => `${prefix}/${row.id}`}
        rowActions={retail ? (row) => <CopyOrderCode code={row.code} /> : undefined}
        rowTone={(row) => (turn(row) ? 'turn' : undefined)}
        emptyTitle={onlyTurn ? 'Không có hồ sơ chờ xử lý' : 'Chưa có khiếu nại'}
        emptyIcon="flag"
        emptyText={
          onlyTurn
            ? 'Chọn Tất cả để xem những hồ sơ khác.'
            : side === 'buyer'
              ? 'Bạn có thể tạo khiếu nại khi kiểm nhận đơn hàng.'
              : 'Hồ sơ sẽ xuất hiện khi khách gửi khiếu nại.'
        }
        columns={[
          {
            key: 'code',
            header: 'Mã đơn',
            title: true,
            nowrap: true,
            cell: (row) =>
              retail ? <span title={row.code}>{retailCodeLabel(row.code)}</span> : row.code,
          },
          {
            key: 'parties',
            header:
              side === 'buyer' ? 'Nhà vườn' : side === 'farm' ? 'Khách mua' : 'Khách mua và vườn',
            cell: (row) =>
              side === 'buyer' ? (
                row.farmName
              ) : (
                <span>
                  {row.buyerName}
                  {side === 'staff' && <span className={styles.queueMeta}>{row.farmName}</span>}
                </span>
              ),
          },
          {
            key: 'issue',
            header: 'Vấn đề',
            cell: (row) => <span className={styles.queueIssue}>{row.issue}</span>,
          },
          {
            key: 'state',
            header: 'Trạng thái',
            cell: (row) => {
              const action = turn(row);
              return (
                <span>
                  {action && <strong className={styles.turn}>{action}</strong>}
                  {(!action || !row.replacementDueAt) && (
                    <StatusPill
                      status={row.status}
                      label={row.replacementDueAt ? 'Chờ giao bù' : states[row.status]}
                    />
                  )}
                </span>
              );
            },
          },
          {
            key: 'timing',
            header: 'Thời gian',
            cell: (row) => {
              const responseDue =
                row.status === 'awaiting_vendor_response' && row.vendorResponseDueAt;
              return (
                <span>
                  {row.replacementDueAt ? 'Hạn giao bù' : responseDue ? 'Hạn phản hồi' : 'Mở hồ sơ'}
                  <span className={styles.queueMeta}>
                    {dateTime(row.replacementDueAt || responseDue || row.createdAt)}
                  </span>
                </span>
              );
            },
          },
        ]}
      />
    </>
  );
}
