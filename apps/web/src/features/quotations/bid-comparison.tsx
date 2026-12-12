import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Checkbox } from '../../components/controls';
import { Disclosure } from '../../components/disclosure';
import { Seal } from '../../components/ornament';
import { StatusPill } from '../../components/ui';
import { date, money, unitName } from '../../lib/format';
import { ThreadAction } from '../messaging/thread-action';
import { DataTable, type Column } from '../workspace/data-table';
import { Command } from '../workspace/forms';
import workspace from '../workspace/workspace.module.css';
import { bidStatus, quotePath, type Bid, type RequestDetail } from './api';
import styles from './bid-comparison.module.css';
import { QuotedFlowers, RevisionPanel } from './rfq-lines';

const farmName = (bid: Bid) => bid.artisan?.name ?? 'Nhà vườn';

function FarmCell({ bid }: { bid: Bid }) {
  return (
    <span className={styles.farm}>
      <span className={styles.farmRow}>
        {bid.artisan ? (
          <Link to={'/nha-vuon/' + bid.artisan.slug}>{bid.artisan.name}</Link>
        ) : (
          'Nhà vườn'
        )}
        {bid.artisan && <Seal size="sm" label="BQL xác nhận" />}
      </span>
      <span className={styles.sub}>
        {bid.rating
          ? `${bid.rating.average.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ★ (${bid.rating.count} đánh giá)`
          : 'Chưa có đánh giá'}
      </span>
      {bid.status !== 'submitted' && (
        <StatusPill status={bid.status} label={bidStatus[bid.status] ?? bid.status} />
      )}
      {bid.lateDelivery && <span className={styles.warning}>Giao sau ngày bạn cần</span>}
      {bid.expiresBeforeDeadline && (
        <span className={styles.warning}>Giá hết hiệu lực trước hạn mới</span>
      )}
    </span>
  );
}

function columns(request: RequestDetail): Column<Bid>[] {
  const unit = unitName[request.unit ?? ''] ?? '';
  const requestQuantity = request.quantity;
  const lines = request.lineItems ?? [];
  const pricing: Column<Bid>[] =
    lines.length > 1
      ? [
          {
            key: 'lines',
            header: 'Từng loại hoa',
            bare: true,
            cell: (bid) => <QuotedFlowers lines={lines} bid={bid} />,
          },
        ]
      : [
          {
            key: 'quantity',
            header: 'Số lượng chào',
            numeric: true,
            cell: (bid) => {
              const ratio =
                requestQuantity && requestQuantity > 0
                  ? Math.min(100, Math.round((bid.quantity / requestQuantity) * 100))
                  : null;
              return (
                <div className={styles.qtyCell}>
                  <span>
                    {bid.quantity.toLocaleString('vi-VN')} {unit}
                  </span>
                  {ratio !== null && (
                    <div className={styles.qtyBarWrap} aria-label={`Đáp ứng ${ratio}% nhu cầu`}>
                      <div className={styles.qtyTrack}>
                        <span className={styles.qtyFill} style={{ width: `${ratio}%` }} />
                      </div>
                      <span className={styles.sub}>{ratio}% nhu cầu</span>
                    </div>
                  )}
                </div>
              );
            },
          },
          {
            key: 'price',
            header: 'Đơn giá',
            numeric: true,
            cell: (bid) => money(bid.unitPrice),
          },
        ];
  return [
    { key: 'farm', header: 'Nhà vườn', title: true, cell: (bid) => <FarmCell bid={bid} /> },
    ...pricing,
    {
      key: 'total',
      header: 'Thành tiền',
      numeric: true,
      cell: (bid) => <strong>{money(bid.total)}</strong>,
    },
    { key: 'delivery', header: 'Ngày giao', numeric: true, cell: (bid) => date(bid.deliverableOn) },
    { key: 'valid', header: 'Giá đến ngày', numeric: true, cell: (bid) => date(bid.validUntil) },
  ];
}

export function QuoteComparisonTable({
  request,
  rowActions,
}: {
  request: RequestDetail;
  rowActions?: (bid: Bid) => ReactNode;
}) {
  return (
    <DataTable
      label="So sánh chào giá"
      columns={columns(request)}
      rows={request.bids}
      rowKey={(bid) => bid.id}
      rowActions={rowActions}
      actionsBelow
      emptyTitle="Chưa có chào giá"
      emptyText="Chào giá của nhà vườn sẽ xuất hiện ở đây."
    />
  );
}

/**
 * So sánh các chào giá trên một bảng. Mỗi dòng có nút nhắn tin và, khi chào giá đủ số lượng, nút chấp nhận;
 * ghi chú, giá từng dòng hoa và đề nghị chỉnh sửa nằm trong phần mở rộng bên dưới.
 */
export function BidComparison({
  request,
  onOrder,
}: {
  request: RequestDetail;
  onOrder: (result: unknown) => void;
}) {
  const unit = unitName[request.unit ?? ''] ?? '';
  const canDecide = request.status === 'bidding';
  const multiLine = (request.lineItems?.length ?? 0) > 1;
  const acceptable = (bid: Bid) => canDecide && bid.status === 'submitted' && bid.coversRequest;
  const partial = request.bids.filter(
    (bid) => canDecide && bid.status === 'submitted' && !bid.coversRequest,
  );
  const canRevise = (bid: Bid) => request.phase === 'receiving' && bid.status === 'submitted';
  const detailed = request.bids.filter((bid) => bid.note || bid.revision || canRevise(bid));
  return (
    <>
      <QuoteComparisonTable
        request={request}
        rowActions={(bid) => (
          <>
            {acceptable(bid) && (
              <Command
                dialogFields
                endpoint={`${quotePath}/${request.id}/accept-bid`}
                label="Chấp nhận chào giá"
                extra={
                  <Checkbox name="payUpfront" label="Thanh toán toàn bộ ngay sau khi chấp nhận" />
                }
                collect={(values) => ({ payUpfront: values.get('payUpfront') === 'on' })}
                confirm={
                  <>
                    <p>
                      Bạn chấp nhận chào giá của <strong>{farmName(bid)}</strong>:
                    </p>
                    {multiLine ? (
                      <>
                        <QuotedFlowers lines={request.lineItems ?? []} bid={bid} />
                        <strong>Tổng chào giá {money(bid.total)}</strong>
                      </>
                    ) : (
                      <ul>
                        <li>
                          Số lượng: {bid.quantity.toLocaleString('vi-VN')} {unit}
                        </li>
                        <li>
                          Đơn giá: {money(bid.unitPrice)} / {unit}
                        </li>
                        <li>
                          Thành tiền: <strong>{money(bid.total)}</strong>
                        </li>
                      </ul>
                    )}
                    <p>
                      Chào giá này được chọn và hệ thống tạo đơn hàng với nhà vườn này. Không hoàn
                      tác được.
                    </p>
                  </>
                }
                body={{ bidId: bid.id, bidVersion: bid.version }}
                after={onOrder}
              />
            )}
            {canDecide && bid.status === 'submitted' && !bid.coversRequest && (
              <span className={styles.sub}>Đáp ứng một phần</span>
            )}
            {request.invitedFarms
              ?.filter((farm) => farm.slug === bid.artisan?.slug)
              .map((farm) => (
                <ThreadAction
                  key={farm.id}
                  label="Nhắn tin"
                  ariaLabel={`Nhắn tin với ${farm.name}`}
                  context={{ contextType: 'rfq_thread', contextId: request.id, artisanId: farm.id }}
                />
              ))}
          </>
        )}
      />
      {partial.length > 0 && (
        <p className={styles.note}>
          Chào giá đáp ứng một phần số lượng chưa chấp nhận trực tiếp được.{' '}
          {request.scope === 'general'
            ? 'Bạn có thể tự chia đơn cho các nhà vườn ở dưới hoặc nhờ BQL điều phối.'
            : 'Với yêu cầu gửi trực tiếp, bạn có thể hủy yêu cầu hoặc tạo yêu cầu mới với số lượng phù hợp.'}
        </p>
      )}
      {detailed.map((bid) => (
        <Disclosure key={bid.id} summary={`Chi tiết chào giá: ${farmName(bid)}`}>
          <div className={workspace.list}>
            {bid.note && <p>{bid.note}</p>}

            <RevisionPanel request={request} bid={bid} />
          </div>
        </Disclosure>
      ))}
    </>
  );
}

/** Nhà vườn được mời nhưng chưa gửi chào giá vẫn nhắn tin được. */
export function WaitingFarms({ request }: { request: RequestDetail }) {
  const quoted = new Set(request.bids.map((bid) => bid.artisan?.slug));
  const waiting = request.invitedFarms?.filter((farm) => !quoted.has(farm.slug)) ?? [];
  if (!waiting.length) return null;
  return (
    <Disclosure summary={`Nhà vườn được mời, chưa chào giá (${waiting.length})`}>
      <ul className={styles.waiting}>
        {waiting.map((farm) => (
          <li key={farm.id}>
            <span>{farm.name}</span>
            <ThreadAction
              label="Nhắn tin"
              ariaLabel={`Nhắn tin với ${farm.name}`}
              context={{ contextType: 'rfq_thread', contextId: request.id, artisanId: farm.id }}
            />
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
