import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Checkbox } from '../../components/controls';
import { Disclosure } from '../../components/disclosure';
import { Drawer } from '../../components/drawer';
import { Seal } from '../../components/ornament';
import { Button, StatusPill } from '../../components/ui';
import { date, money, unitName } from '../../lib/format';
import { ThreadAction } from '../messaging/thread-action';
import { DataTable, type Column } from '../workspace/data-table';
import { Command } from '../workspace/forms';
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
    {
      key: 'delivery',
      header: 'Ngày giao',
      numeric: true,
      cell: (bid) => (
        <span className={styles.farm}>
          {date(bid.deliverableOn)}
          <span className={styles.sub}>giá đến {date(bid.validUntil)}</span>
        </span>
      ),
    },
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

/** Một chào giá trên một dòng yêu cầu: "số chào/số cần đơn vị × đơn giá = thành tiền". */
function quotedRows(request: RequestDetail, bid: Bid) {
  const lines = request.lineItems ?? [];
  const math = (quantity: number, needed: number | null, unit: string, price: number) =>
    `${quantity.toLocaleString('vi-VN')}${needed ? `/${needed.toLocaleString('vi-VN')}` : ''} ${unit} × ${money(price)} = `;
  if (lines.length < 2) {
    return [
      {
        key: bid.id,
        title: null,
        math: math(
          bid.quantity,
          request.quantity,
          unitName[request.unit ?? ''] ?? '',
          bid.unitPrice,
        ),
        amount: money(bid.total),
      },
    ];
  }
  return lines.map((line) => {
    const quote = bid.lineItems?.find((item) => item.rfqLineItemId === line.id);
    return {
      key: line.id,
      title: line.title,
      math: quote
        ? math(quote.maxQuantity, line.quantity, unitName[line.unit] ?? '', Number(quote.unitPrice))
        : 'Không chào dòng này',
      amount: quote ? money(quote.maxQuantity * Number(quote.unitPrice)) : null,
    };
  });
}

/** Khách mua: mỗi chào giá là một khối của cùng một bảng, hàng đầu có nút, bên dưới là từng loại hoa. */
function BidBlocks({
  request,
  actions,
}: {
  request: RequestDetail;
  actions: (bid: Bid) => ReactNode;
}) {
  return (
    <table className={styles.bids} aria-label="So sánh chào giá">
      {request.bids.map((bid) => (
        <tbody key={bid.id}>
          <tr className={styles.bidHead}>
            <th scope="row">
              <FarmCell bid={bid} />
            </th>
            <td>
              <strong className={styles.bidTotal}>{money(bid.total)}</strong>
            </td>
            <td>
              <span className={styles.farm}>
                Giao {date(bid.deliverableOn)}
                <span className={styles.sub}>giá đến {date(bid.validUntil)}</span>
              </span>
            </td>
            <td className={styles.bidActions}>
              <div>{actions(bid)}</div>
            </td>
          </tr>
          {quotedRows(request, bid).map((row) => (
            <tr key={row.key} className={styles.bidLine}>
              <td colSpan={4}>
                {row.title && <strong>{row.title}</strong>}
                <span>
                  {row.math}
                  {row.amount && <b>{row.amount}</b>}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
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
  const detailed = (bid: Bid) => Boolean(bid.note || bid.revision || canRevise(bid));
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = request.bids.find((bid) => bid.id === openId);
  const actions = (bid: Bid) => (
    <>
      {acceptable(bid) && (
        <Command
          dialogFields
          endpoint={`${quotePath}/${request.id}/accept-bid`}
          label="Chấp nhận chào giá"
          extra={<Checkbox name="payUpfront" label="Thanh toán toàn bộ ngay sau khi chấp nhận" />}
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
                Chào giá này được chọn và hệ thống tạo đơn hàng với nhà vườn này. Không hoàn tác
                được.
              </p>
            </>
          }
          body={{ bidId: bid.id, bidVersion: bid.version }}
          after={onOrder}
        />
      )}
      {detailed(bid) && (
        <Button
          type="button"
          tone="secondary"
          aria-label={`${canRevise(bid) && !bid.revision ? 'Đề nghị chỉnh sửa' : 'Chi tiết'} chào giá của ${farmName(bid)}`}
          onClick={() => setOpenId(bid.id)}
        >
          {canRevise(bid) && !bid.revision ? 'Đề nghị sửa' : 'Chi tiết'}
        </Button>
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
  );
  return (
    <>
      <BidBlocks request={request} actions={actions} />
      {partial.length > 0 && (
        <p className={styles.note}>
          Chào giá đáp ứng một phần số lượng chưa chấp nhận trực tiếp được.{' '}
          {request.scope === 'general'
            ? 'Bạn có thể tự chia đơn cho các nhà vườn ở dưới hoặc nhờ BQL điều phối.'
            : 'Với yêu cầu gửi trực tiếp, bạn có thể hủy yêu cầu hoặc tạo yêu cầu mới với số lượng phù hợp.'}
        </p>
      )}
      {opened && (
        <BidDrawer
          request={request}
          bid={opened}
          sendable={canRevise(opened) && !opened.revision}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}

/** Ghi chú của vườn và đề nghị chỉnh sửa một chào giá. */
function BidDrawer({
  request,
  bid,
  sendable,
  onClose,
}: {
  request: RequestDetail;
  bid: Bid;
  sendable: boolean;
  onClose: () => void;
}) {
  const formId = useId();
  const [busy, setBusy] = useState(false);
  return (
    <Drawer
      open
      size="wide"
      title={`Chào giá của ${farmName(bid)}`}
      onClose={onClose}
      footer={
        sendable ? (
          <Button form={formId} busy={busy} disabled={busy}>
            Gửi đề nghị
          </Button>
        ) : undefined
      }
    >
      {bid.note && <p>{bid.note}</p>}
      <RevisionPanel
        request={request}
        bid={bid}
        formId={formId}
        onBusy={setBusy}
        onSent={onClose}
      />
    </Drawer>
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
