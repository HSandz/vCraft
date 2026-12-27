import { useLocation, useSearchParams } from 'react-router';
import { StatusPill } from '../../components/ui';
import { date, dateTime, unitName } from '../../lib/format';
import { DataTable } from '../workspace/data-table';
import styles from '../workspace/workspace.module.css';
import { LIST_RETURN, detailFromList, listBack } from '../../lib/list-navigation';
import { requestStages, type RequestSummary } from './api';

/** Đích quay lại danh sách của trang chi tiết: giữ bộ lọc và trang khi đến từ danh sách. */
export function useListBack(route: string) {
  const [params] = useSearchParams();
  return listBack(route, params.get(LIST_RETURN));
}

export interface BidDeadlineView {
  text: string;
  meta?: string;
  closed: boolean;
}

/**
 * Định dạng cột "Hạn chào giá" theo giai đoạn thực tế (OPS-09):
 * tránh cả cột toàn dấu gạch ngang hoặc hiển thị hạn cũ như hạn đang chạy.
 */
export function formatBidDeadline(
  item: Pick<RequestSummary, 'phase' | 'status' | 'bidDeadline'>,
  now = new Date(),
): BidDeadlineView {
  if (item.phase === 'receiving' && item.bidDeadline) {
    const expired = Date.parse(item.bidDeadline) < now.getTime();
    return expired
      ? { text: 'Đã hết hạn', meta: dateTime(item.bidDeadline), closed: true }
      : { text: dateTime(item.bidDeadline), closed: false };
  }
  if (item.status === 'draft') {
    return { text: 'Chưa mở chào giá', closed: false };
  }
  return {
    text: 'Đã kết thúc',
    meta: item.bidDeadline ? date(item.bidDeadline) : undefined,
    closed: true,
  };
}

export function RequestTable({
  label,
  route,
  items,
  audience,
}: {
  label: string;
  route: string;
  items: RequestSummary[];
  audience: 'buyer' | 'coordinator';
}) {
  const { search } = useLocation();
  return (
    <DataTable
      label={label}
      rows={items}
      rowKey={(item) => item.id}
      rowHref={(item) => detailFromList(route, item.id, search)}
      rowTone={(item) =>
        audience === 'buyer' && item.nextStep?.actor === 'buyer' ? 'turn' : undefined
      }
      columns={[
        {
          key: 'title',
          header: 'Yêu cầu',
          title: true,
          cell: (item) => (
            <>
              {item.title || 'Yêu cầu chưa đặt tên'}
              {audience === 'buyer' && item.nextStep?.actor === 'buyer' && (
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
          cell: (item) => {
            // A5. Chỉ điều phối viên cần đối chiếu hạn cũ sau khi đã đóng chào giá.
            if (audience === 'buyer' && item.phase !== 'receiving') return '—';
            const view = formatBidDeadline(item);
            return (
              <span>
                <span>{view.text}</span>
                {view.meta && <span className={styles.tableMeta}>{view.meta}</span>}
              </span>
            );
          },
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
