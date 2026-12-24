import { StatusPill } from '../../components/ui';
import { date, dateTime, unitName } from '../../lib/format';
import { DataTable } from '../workspace/data-table';
import styles from '../workspace/workspace.module.css';
import { requestStages, type RequestSummary } from './api';

export function RequestTable({
  label,
  route,
  items,
  highlightBuyerTurn = false,
}: {
  label: string;
  route: string;
  items: RequestSummary[];
  highlightBuyerTurn?: boolean;
}) {
  return (
    <DataTable
      label={label}
      rows={items}
      rowKey={(item) => item.id}
      rowHref={(item) => `${route}/${item.id}`}
      rowTone={(item) =>
        highlightBuyerTurn && item.nextStep?.actor === 'buyer' ? 'turn' : undefined
      }
      columns={[
        {
          key: 'title',
          header: 'Yêu cầu',
          title: true,
          cell: (item) => (
            <>
              {item.title || 'Yêu cầu chưa đặt tên'}
              {highlightBuyerTurn && item.nextStep?.actor === 'buyer' && (
                <span className={styles.tableMeta}>Đến lượt bạn</span>
              )}
            </>
          ),
        },
        {
          key: 'code',
          header: 'Mã',
          nowrap: true,
          cell: (item) => <span className={styles.tableCode}>{item.code}</span>,
        },
        {
          key: 'quantity',
          header: 'Số lượng',
          numeric: true,
          cell: (item) =>
            item.quantity
              ? `${item.quantity.toLocaleString('vi-VN')} ${unitName[item.unit ?? ''] ?? ''}`
              : '—',
        },
        {
          key: 'quotes',
          header: 'Chào giá',
          numeric: true,
          // Yêu cầu đã chốt hoặc đã đóng không còn chào giá chờ chọn, nên không ghi số 0.
          cell: (item) => (item.phase === 'receiving' || item.liveBids ? item.liveBids : '—'),
        },
        { key: 'needed', header: 'Cần giao', numeric: true, cell: (item) => date(item.neededOn) },
        {
          key: 'deadline',
          header: 'Hạn chào giá',
          cell: (item) =>
            item.phase === 'receiving' && item.bidDeadline ? dateTime(item.bidDeadline) : '—',
        },
        {
          key: 'status',
          header: 'Trạng thái',
          cell: (item) => <StatusPill status={item.status} label={requestStages[item.status]} />,
        },
      ]}
    />
  );
}
