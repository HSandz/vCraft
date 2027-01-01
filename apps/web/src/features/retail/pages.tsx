import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ThreadAction } from '../messaging/thread-action';
import { CopyOrderCode, retailCodeLabel } from './order-code';
import { OpenRetailDispute } from './disputes';
import { Link, useNavigate, useParams } from 'react-router';
import { Select } from '../../components/controls';
import { FactList } from '../../components/fact-list';
import { PhotoLightbox } from '../../components/photo-lightbox';
import { Stepper } from '../../components/stepper';
import { ActionLink, Button, Notice, StatusPill, ConfirmDialog } from '../../components/ui';
import photos from '../quotations/photos.module.css';
import { DetailLayout } from '../workspace/detail-layout';
import { bundleNote, date, dateTime, unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import { farmAccess, useSession } from '../auth/api';
import { formatAddressRegion, hasCoordinates } from '../auth/address-format';
import { Protected } from '../auth/pages';
import { EvidenceField, evidenceFiles, vnd } from '../payments/commercial';
import { ReviewForm } from '../reviews/components';
import { uploadEvidence } from '../workspace/api';
import { ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { PageStatusHeader } from '../workspace/page-status';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  cartKey,
  deliverRetailOrder,
  readRetailOrder,
  retailStates,
  saveCartItem,
  type Cart,
  type RetailDetail,
  type RetailOrder,
} from './api';
import { PaymentBox } from './payment-box';
import styles from './retail.module.css';

const RETAIL_ORDER_STEPS = [
  { key: 'pending_payment', label: 'Chờ thanh toán' },
  { key: 'confirmed', label: 'Đã xác nhận' },
  { key: 'preparing', label: 'Đang chuẩn bị' },
  { key: 'in_transit', label: 'Đang giao' },
  { key: 'delivered', label: 'Đã giao' },
  { key: 'completed', label: 'Hoàn tất' },
] as const;

/** Trạng thái còn chờ giao, lúc mốc hẹn giao còn ý nghĩa. */
const AWAITING_DELIVERY = new Set(['pending_payment', 'confirmed', 'preparing', 'in_transit']);

const COD_ORDER_STEPS = RETAIL_ORDER_STEPS.filter((step) => step.key !== 'pending_payment').map(
  (step) =>
    step.key === 'in_transit' ? { ...step, label: 'Đang giao · Thu tiền khi giao' } : step,
);

const RETAIL_STEP_KEYS = new Set<string>(RETAIL_ORDER_STEPS.map((step) => step.key));

type RetailFilterKey =
  'all' | 'pending_payment' | 'processing' | 'delivered' | 'completed' | 'closed';

const RETAIL_FILTERS: { key: RetailFilterKey; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'pending_payment', label: 'Chờ thanh toán' },
  { key: 'processing', label: 'Đang xử lý' },
  { key: 'delivered', label: 'Chờ kiểm nhận' },
  { key: 'completed', label: 'Hoàn tất' },
  { key: 'closed', label: 'Khiếu nại / Hủy' },
];

interface RetailOrderPage {
  items: RetailOrder[];
  counts: Record<RetailFilterKey, number>;
  total: number;
  page: number;
  pageSize: number;
}

function useReorder() {
  const client = useQueryClient();
  const user = useSession().data?.user;
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (order: RetailDetail) => {
      const items = order.items;
      let latestCart: Cart | null = null;
      let addedCount = 0;
      let failedCount = 0;
      for (const item of items) {
        if (!item.reorderOffer || item.reorderOffer.stockQty < item.quantity) {
          failedCount += 1;
          continue;
        }
        try {
          latestCart = await saveCartItem({
            variantId: item.variantId,
            quantity: item.quantity,
            add: true,
          });
          addedCount += 1;
        } catch {
          failedCount += 1;
        }
      }
      if (!latestCart || addedCount === 0) {
        throw new Error(
          'Không thêm được sản phẩm nào từ đơn này (có thể đã hết hàng hoặc ngừng bán).',
        );
      }
      return { cart: latestCart, addedCount, failedCount, thumbnail: order.thumbnail ?? undefined };
    },
    onSuccess: ({ cart, addedCount, failedCount, thumbnail }) => {
      client.setQueryData([...cartKey, user?.id ?? 'guest'], cart);
      notify.success(
        addedCount > 1 ? `Đã thêm ${addedCount} sản phẩm vào giỏ` : 'Đã thêm hoa vào giỏ',
        {
          id: 'cart-added',
          description:
            failedCount > 0
              ? `Giỏ hàng có ${cart.count} sản phẩm. ${failedCount} mục không còn khả dụng.`
              : `Giỏ hàng có ${cart.count} sản phẩm`,
          ...(thumbnail && { image: thumbnail }),
          action: { label: 'Xem giỏ', onClick: () => navigate('/gio-hang') },
        },
      );
    },
    onError: (error) => {
      notify.failure(error);
    },
  });
}

export function RetailOrdersPage() {
  return (
    <Protected roles={['member']}>
      <Workspace title="Đơn mua lẻ">
        <RetailList />
      </Workspace>
    </Protected>
  );
}
export function FarmRetailPage() {
  const { id } = useParams();
  return (
    <Protected farm={{}}>
      {id ? (
        <OrderPane key={id} id={id} farm />
      ) : (
        <Workspace title="Đơn bán lẻ" actions={<CodForm />}>
          <RetailList farm />
        </Workspace>
      )}
    </Protected>
  );
}
function RetailList({ farm = false }: { farm?: boolean }) {
  const { params, setParams, page } = useListParams();
  const activeFilter =
    RETAIL_FILTERS.find((item) => item.key === params.get('trang-thai'))?.key ?? 'all';
  const query = useWorkspaceQuery<RetailOrderPage>(
    `${farm ? '/api/my/retail-orders' : '/api/retail-orders'}?group=${activeFilter}&page=${page}`,
  );
  const setFilter = (key: string) => {
    const next = new URLSearchParams(params);
    next.delete('trang');
    if (key === 'all') next.delete('trang-thai');
    else next.set('trang-thai', key);
    setParams(next, { replace: true });
  };
  return (
    <section className={styles.panel}>
      <QueryContent
        query={query}
        empty={(data) => !data.counts.all}
        emptyTitle={farm ? 'Chưa có đơn bán lẻ' : 'Chưa có đơn mua lẻ'}
        next={
          farm ? (
            'Đơn mua của khách sẽ xuất hiện ở đây.'
          ) : (
            <ActionLink to="/hoa?kenh=retail">Xem danh mục hoa</ActionLink>
          )
        }
      >
        {({ items, counts, total, page: currentPage, pageSize }) => {
          const options = RETAIL_FILTERS.map((item) => ({
            ...item,
            count: counts[item.key],
          }));
          return (
            <>
              <div className={styles.mobileFilter}>
                <Select
                  aria-label="Lọc đơn theo trạng thái"
                  value={activeFilter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  {options.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label} ({item.count})
                    </option>
                  ))}
                </Select>
              </div>
              <div className={styles.filterChips} role="group" aria-label="Lọc đơn theo trạng thái">
                {options.map((item) => {
                  const { count } = item;
                  const pressed = activeFilter === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={styles.filterChip}
                      aria-pressed={pressed}
                      onClick={() => setFilter(item.key)}
                    >
                      {item.label}
                      {count > 0 && <span className={styles.filterCount}>{count}</span>}
                    </button>
                  );
                })}
              </div>
              {items.length ? (
                <DataTable
                  key={activeFilter}
                  label={farm ? 'Danh sách đơn bán lẻ' : 'Danh sách đơn mua lẻ'}
                  rows={items}
                  rowKey={(order) => order.id}
                  rowTone={(order) => (order.overdue ? 'late' : undefined)}
                  rowHref={(order) => `${farm ? '/quan-ly/don-ban-le' : '/don-mua'}/${order.id}`}
                  actionsBelow
                  rowActions={
                    farm
                      ? undefined
                      : (order) => order.status === 'completed' && <ReorderButton order={order} />
                  }
                  columns={[
                    {
                      key: 'title',
                      header: 'Hoa trong đơn',
                      title: true,
                      cell: (order) => (
                        <span className={styles.orderTitle}>
                          {!farm && order.thumbnail && (
                            <img loading="lazy" src={order.thumbnail} alt="" />
                          )}
                          <span>
                            {order.titles?.[0] ?? order.farmName}
                            {(order.titles?.length ?? 0) > 1 &&
                              ` và ${order.titles!.length - 1} loại khác`}
                            {order.isSampleOrder && (
                              <small className={styles.orderMeta}>Hộp mẫu</small>
                            )}
                          </span>
                        </span>
                      ),
                    },
                    ...(farm
                      ? []
                      : [
                          {
                            key: 'farm',
                            header: 'Nhà vườn',
                            cell: (order: RetailOrder) => order.farmName,
                          },
                        ]),
                    {
                      key: 'code',
                      header: 'Mã',
                      nowrap: true,
                      cell: (order) => (
                        <span className={styles.shortCode}>
                          <span title={order.code}>{retailCodeLabel(order.code)}</span>
                          <CopyOrderCode code={order.code} />
                        </span>
                      ),
                    },
                    {
                      key: 'slot',
                      header: 'Hẹn giao',
                      nowrap: true,
                      cell: (order) =>
                        AWAITING_DELIVERY.has(order.status)
                          ? dateTime(order.expectedDeliveryEnd)
                          : order.timeSlot,
                    },
                    {
                      key: 'total',
                      header: 'Tổng tiền',
                      numeric: true,
                      cell: (order) => vnd(order.totalVnd),
                    },
                    {
                      key: 'status',
                      header: 'Trạng thái',
                      cell: (order) => (
                        <>
                          <StatusPill
                            status={order.status}
                            label={retailStates[order.status] ?? order.status}
                          />
                          {order.batchRevoked && AWAITING_DELIVERY.has(order.status) && (
                            <StatusPill status="revoked" label="Tạm dừng giao" tone="warn" />
                          )}
                          {order.reportedMissingAt && order.status === 'in_transit' && (
                            <StatusPill
                              status="pending"
                              label={
                                order.missingAcknowledgedAt ? 'Đang xác minh' : 'Báo chưa nhận'
                              }
                            />
                          )}
                          {order.overdue && (
                            <>
                              {' '}
                              <StatusPill status="overdue" tone="warn" label="Quá hẹn giao" />
                            </>
                          )}
                        </>
                      ),
                    },
                  ]}
                />
              ) : (
                <div className={styles.emptyFilter}>
                  <p>Không có đơn nào ở trạng thái này.</p>
                  <Button type="button" tone="quiet" onClick={() => setFilter('all')}>
                    Xem tất cả đơn
                  </Button>
                </div>
              )}
              <ListPager
                page={currentPage}
                size={pageSize}
                total={total}
                totalLabel="đơn"
                onChange={(value) => {
                  const next = new URLSearchParams(params);
                  if (value === 1) next.delete('trang');
                  else next.set('trang', String(value));
                  setParams(next);
                }}
              />
            </>
          );
        }}
      </QueryContent>
    </section>
  );
}
function ReorderButton({ order }: { order: RetailOrder }) {
  const reorder = useReorder();
  const review = useMutation({
    mutationFn: () => readRetailOrder(order.id),
    onError: (error) => {
      notify.failure(error);
    },
  });
  const detail = review.data;
  const anyAvailable = detail?.items.some(
    (i) => i.reorderOffer && i.reorderOffer.stockQty >= i.quantity,
  );
  return (
    <>
      <Button
        type="button"
        tone="secondary"
        busy={review.isPending || reorder.isPending}
        onClick={() => review.mutate()}
      >
        Mua lại
      </Button>
      {detail && (
        <ConfirmDialog
          open
          title="Mua lại cùng quy cách"
          confirmLabel={anyAvailable ? 'Thêm vào giỏ' : 'Đóng'}
          busy={reorder.isPending}
          onClose={() => review.reset()}
          onConfirm={() => {
            if (anyAvailable) reorder.mutate({ ...detail, thumbnail: order.thumbnail });
            review.reset();
          }}
        >
          <p>
            Vườn chọn lứa phù hợp. Lô có thể khác lần trước. Kiểm tra giá và số lượng trong giỏ
            trước khi đặt.
          </p>
          <ul>
            {detail.items.map((item) => {
              const offer = item.reorderOffer;
              return (
                <li key={item.id}>
                  <strong>{item.titleSnapshot}</strong> · {item.quantity}{' '}
                  {unitName[item.unitSnapshot]}
                  {bundleNote(item.unitSnapshot, item.bundleSizeSnapshot)}
                  <p>
                    Đơn giá cũ {vnd(item.unitPriceVnd)}.{' '}
                    {offer
                      ? `${offer.label}${bundleNote(offer.unit, offer.bundleSize)} hiện ${vnd(String(offer.price))}, còn ${offer.stockQty} ${unitName[offer.unit]}.`
                      : 'Quy cách này không còn được bán.'}
                  </p>
                  {(!offer || offer.stockQty < item.quantity) && <p>Sẽ bỏ qua dòng này.</p>}
                </li>
              );
            })}
          </ul>
        </ConfirmDialog>
      )}
    </>
  );
}
function CodForm() {
  const user = useSession().data?.user;
  const isOwner = farmAccess(user, { owner: true });
  const query = useWorkspaceQuery<{ codEnabled: boolean }>('/api/my/retail-cod', isOwner);
  if (!isOwner) return null;
  return (
    <QueryContent query={query}>
      {(data) => (
        <Command
          endpoint="/api/my/retail-cod"
          body={{ enabled: !data.codEnabled }}
          label={data.codEnabled ? 'Tắt nhận đơn COD' : 'Bật nhận đơn COD'}
        />
      )}
    </QueryContent>
  );
}

export function RetailOrderPage() {
  const { id = '' } = useParams();
  return (
    <Protected roles={['member']}>
      <OrderPane key={id} id={id} />
    </Protected>
  );
}
/** Tiêu đề nói hoa và số lượng; mã đơn là dòng phụ sao chép được. */
function orderTitle(order: RetailDetail) {
  const [first, ...rest] = order.items;
  if (!first) return `Đơn ${order.code}`;
  return `${first.titleSnapshot}, ${first.quantity} ${unitName[first.unitSnapshot]}${
    rest.length ? ` và ${rest.length} loại khác` : ''
  }`;
}
function OrderPane({ id, farm = false }: { id: string; farm?: boolean }) {
  const query = useWorkspaceQuery<RetailDetail>('/api/retail-orders/' + id);
  return (
    <Workspace
      title={query.data ? orderTitle(query.data) : 'Chi tiết đơn bán lẻ'}
      back={{ to: farm ? '/quan-ly/don-ban-le' : '/don-mua', label: 'Danh sách đơn' }}
    >
      <QueryContent query={query}>
        {(order) => <OrderContent order={order} farm={farm} />}
      </QueryContent>
    </Workspace>
  );
}
function OrderContent({ order, farm }: { order: RetailDetail; farm: boolean }) {
  const address = order.deliveryAddressSnapshot;
  const path = '/api/retail-orders/' + order.id;
  const version = { version: order.version };
  const [uploaded, setUploaded] = useState(false);
  const blocked = order.batchRevoked || order.waitForHarvest;
  const canHandoff = farm && !blocked && !order.otpLocked && order.status === 'in_transit';
  const deliver = useWrite(
    async (values: FormData) => {
      const photos = evidenceFiles(values, 'pod');
      if (!uploaded && photos.length) {
        await uploadEvidence('retail-pod', order.id, photos);
        setUploaded(true);
      }
      return deliverRetailOrder(order.id, {
        ...version,
        recipientName: values.get('recipientName'),
        otp: values.get('otp'),
      });
    },
    () => {
      notify.success('Đã ghi nhận bàn giao.');
    },
  );
  const action = order.canReportMissing ? (
    <Command
      endpoint={path + '/report-missing'}
      label="Báo chưa nhận hàng"
      body={version}
      primary
      confirm="Chuyển đơn cho điều phối xác minh và thông báo cho nhà vườn. Hệ thống tiếp tục giữ tiền trả trước trong lúc kiểm tra."
    />
  ) : farm && !order.batchRevoked && order.status === 'confirmed' ? (
    <Command endpoint={path + '/prepare'} label="Chuẩn bị đơn" body={version} primary />
  ) : farm && !blocked && order.status === 'preparing' ? (
    <Command endpoint={path + '/dispatch'} label="Bắt đầu giao" body={version} primary />
  ) : canHandoff ? (
    <ActionLink to="#ban-giao">Ghi nhận bàn giao</ActionLink>
  ) : order.canConfirm ? (
    <Command
      endpoint={path + '/confirm'}
      label="Xác nhận đã nhận hàng"
      body={version}
      confirm="Sau xác nhận, hệ thống sẽ quyết toán đơn cho nhà vườn."
      primary
    />
  ) : undefined;
  const awaitingPayment =
    !farm && !order.batchRevoked && order.status === 'pending_payment' && order.payment;
  const prepaid = order.paymentMethod !== 'cod';
  const cancelConsequence = !prepaid
    ? 'Đơn sẽ hủy và không mở lại được. Chưa thu tiền nên không có khoản hoàn.'
    : farm
      ? `Đơn sẽ hủy và không mở lại được. Khách được hoàn toàn bộ ${vnd(order.totalVnd)}, vườn không nhận tiền đơn này.`
      : `Đơn sẽ hủy và không mở lại được. Toàn bộ ${vnd(order.totalVnd)} được đưa vào hàng chờ hoàn cho bạn.`;
  const distinctSigner =
    order.recipientName && order.recipientName.trim() !== address.recipientName.trim()
      ? order.recipientName
      : null;
  const showHandoff = Boolean(order.otpLocked || order.otp || order.images.length > 0);
  const sampleItems =
    !farm && order.status === 'completed' ? order.items.filter((i) => i.isSample) : [];
  return (
    <div className={styles.sections}>
      <DetailLayout
        asideFirst={!awaitingPayment}
        aside={
          <PageStatusHeader
            status={
              <>
                <StatusPill status={order.status} label={retailStates[order.status]} />
                {order.overdue && (
                  <>
                    {' '}
                    <StatusPill status="overdue" tone="warn" label="Quá hẹn giao" />
                  </>
                )}
              </>
            }
            deadline={
              order.inspectionEndsAt && order.status === 'delivered'
                ? { label: 'Hạn kiểm nhận', at: order.inspectionEndsAt }
                : undefined
            }
            facts={[
              {
                label: 'Mã đơn',
                value: <CopyOrderCode code={order.code} showCode />,
              },
              { label: 'Nhà vườn', value: order.farmName },
              { label: 'Tổng tiền', value: vnd(order.totalVnd) },
              ...(AWAITING_DELIVERY.has(order.status)
                ? [{ label: 'Hẹn giao trước', value: dateTime(order.expectedDeliveryEnd) }]
                : []),
              ...(order.isSampleOrder ? [{ label: 'Loại đơn', value: 'Hộp mẫu' }] : []),
            ]}
            action={action}
          >
            <div className={styles.sideActions}>
              <ThreadAction
                context={{ contextType: 'order_thread', contextId: order.id }}
                label={farm ? 'Nhắn tin với khách mua' : 'Nhắn tin với nhà vườn'}
              />
              {sampleItems.length > 0 && (
                <p>Yêu cầu sỉ sẽ dùng giống hoa, quy cách và nhà vườn của hộp mẫu.</p>
              )}
              {sampleItems.map((i) => (
                <ActionLink
                  key={i.id}
                  to={'/yeu-cau-bao-gia/tao?tu-don-mau=' + order.id + '&dong=' + i.id}
                >
                  Đặt sỉ giống hoa này{order.items.length > 1 ? ': ' + i.titleSnapshot : ''}
                </ActionLink>
              ))}
              {!farm && order.status === 'completed' && <ReorderButton order={order} />}
              {order.disputeId && (
                <ActionLink
                  tone="secondary"
                  to={(farm ? '/quan-ly' : '') + '/khieu-nai/ban-le/' + order.disputeId}
                >
                  Xem khiếu nại
                </ActionLink>
              )}
              {order.canReportFailure && (
                <Command
                  endpoint={path + '/delivery-failed'}
                  label="Giao không thành công"
                  body={version}
                  reason="required"
                  reasonField={{ key: 'reason', label: 'Lý do giao không được', min: 5, max: 300 }}
                  confirm="Đơn trở về bước chuẩn bị và mã bàn giao cũ bị hủy. Khách được báo kèm lý do."
                  dialogFields
                />
              )}
              {order.canCancel && (
                <Command
                  endpoint={path + '/cancel'}
                  label="Hủy đơn"
                  body={version}
                  reason="required"
                  reasonField={{ key: 'reason', label: 'Lý do hủy', min: 5, max: 300 }}
                  confirm={cancelConsequence}
                  danger
                />
              )}
            </div>
          </PageStatusHeader>
        }
      >
        {!farm && order.paymentBlocked && !order.batchRevoked && (
          <Notice tone="warning" title="Tạm dừng thanh toán cho cả nhóm đơn">
            Một vườn trong lần đặt này có lô bị thu hồi. Vui lòng không chuyển thêm tiền và chờ điều
            phối xác minh.
          </Notice>
        )}
        {awaitingPayment && (
          <section className={styles.panel} aria-labelledby="payment-title">
            <h2 id="payment-title">Thanh toán đơn hàng</h2>
            <PaymentBox key={awaitingPayment.id} payment={awaitingPayment} />
          </section>
        )}
        {order.status === 'cancelled' && order.cancelReason && (
          <Notice tone="info" title="Đơn đã hủy">
            <p>Lý do: {order.cancelReason}</p>
          </Notice>
        )}
        {(order.refund || order.status === 'refunded') && (
          <Notice tone="info" title={farm ? 'Hoàn tiền cho khách' : 'Khoản hoàn của bạn'}>
            {order.refund ? (
              <div className={styles.refund}>
                <strong>{vnd(order.refund.amountVnd)}</strong>
                {order.refund.paidAt ? (
                  <span>Đã chuyển lúc {dateTime(order.refund.paidAt)}</span>
                ) : (
                  <span>Chờ Ban quản lý chuyển tiền</span>
                )}
                {order.refund.createdAt && (
                  <span>Ghi nhận lúc {dateTime(order.refund.createdAt)}</span>
                )}
              </div>
            ) : (
              <p>Chưa có thông tin chi tiết về khoản hoàn của đơn này.</p>
            )}
            {!farm && <Link to="/tai-khoan?muc=hoan-tien">Xem lịch sử và tài khoản nhận hoàn</Link>}
          </Notice>
        )}
        {order.deliveryFailedReason && (
          <Notice tone="warning" title="Lần giao trước không thành công">
            {order.deliveryFailedReason}
          </Notice>
        )}
        {order.batchRevoked && AWAITING_DELIVERY.has(order.status) && (
          <Notice tone="warning" title="Tạm dừng giao vì lô bị thu hồi">
            Điều phối đã nhận thông báo.{' '}
            {farm
              ? 'Kiểm tra lô với điều phối trước khi giao.'
              : 'Không chuyển thêm tiền hoặc cung cấp mã bàn giao trong lúc xác minh.'}
          </Notice>
        )}
        {!order.batchRevoked && order.waitForHarvest && AWAITING_DELIVERY.has(order.status) && (
          <Notice tone="info" title="Chờ thu hoạch">
            {farm
              ? 'Nếu thu sớm, cập nhật sản lượng thực thu của lô trước khi giao.'
              : 'Vườn có thể giao từ ngày thu hoạch hoặc khi đã xác nhận thu sớm.'}
          </Notice>
        )}
        {order.reportedMissingAt && order.status === 'in_transit' && (
          <Notice
            tone="warning"
            title={
              order.missingAcknowledgedAt ? 'Điều phối đang xác minh' : 'Chờ điều phối tiếp nhận'
            }
          >
            Khách báo chưa nhận hàng lúc {dateTime(order.reportedMissingAt)}.{' '}
            {order.missingAcknowledgedAt &&
              'Tiếp nhận lúc ' + dateTime(order.missingAcknowledgedAt) + '.'}{' '}
            {prepaid && 'Tiền trả trước vẫn được giữ.'}
          </Notice>
        )}
        {order.overdue && !farm && !order.reportedMissingAt && (
          <Notice tone="warning" title="Đơn đã quá hẹn giao">
            {order.canCancel ? 'Bạn có thể hủy đơn. ' : ''}
            {order.status === 'in_transit'
              ? 'Nhắn nhà vườn hoặc báo chưa nhận hàng để điều phối xác minh.'
              : 'Đơn trễ hẹn 3 ngày mà chưa đi giao sẽ tự hủy.'}
          </Notice>
        )}
        {farm && order.codFeeVnd && (
          <Notice tone="info" title={`Thu ${vnd(order.totalVnd)} tiền mặt khi giao`}>
            Vườn giữ tiền mặt. Khi đơn hoàn tất, ví bị trừ phí sàn {vnd(order.codFeeVnd)} (
            {order.commissionBps / 100}% trên tổng gồm phí giao). Tiền còn lại sau phí{' '}
            {vnd(String(BigInt(order.totalVnd) - BigInt(order.codFeeVnd)))}.
          </Notice>
        )}
        {RETAIL_STEP_KEYS.has(order.status) && (
          <section className={styles.panel} aria-label="Tiến trình đơn hàng">
            <Stepper
              steps={order.paymentMethod === 'cod' ? COD_ORDER_STEPS : RETAIL_ORDER_STEPS}
              current={order.status}
              finished={order.status === 'completed'}
              label="Tiến trình đơn bán lẻ"
            />
          </section>
        )}
        <section className={styles.panel}>
          <h2>Hoa trong đơn</h2>
          <DataTable
            label="Hoa trong đơn"
            rows={order.items}
            rowKey={(item) => item.id}
            columns={[
              {
                key: 'item',
                header: 'Sản phẩm',
                title: true,
                cell: (item) => (
                  <>
                    {item.titleSnapshot}
                    {item.batchCode ? (
                      <>
                        {' · '}
                        <Link to={'/lo/' + item.batchCode}>Lô {item.batchCode}</Link>
                        {item.batchStatus === 'revoked'
                          ? ' (đã thu hồi)'
                          : item.waitForHarvest &&
                            AWAITING_DELIVERY.has(order.status) && (
                              <small>
                                {' '}
                                ·{' '}
                                {item.expectedHarvestOn
                                  ? 'Dự kiến thu ' + date(item.expectedHarvestOn)
                                  : 'Chưa có ngày thu hoạch'}
                              </small>
                            )}
                      </>
                    ) : (
                      ' · Vườn chọn lứa phù hợp'
                    )}
                  </>
                ),
              },
              {
                key: 'quantity',
                header: 'Số lượng',
                numeric: true,
                cell: (item) =>
                  `${item.quantity} ${unitName[item.unitSnapshot]}${bundleNote(item.unitSnapshot, item.bundleSizeSnapshot)}`,
              },
              {
                key: 'amount',
                header: 'Thành tiền',
                numeric: true,
                cell: (item) => vnd(item.lineTotalVnd),
              },
            ]}
          />
          <dl className={styles.breakdown}>
            <div>
              <dt>Tiền hoa</dt>
              <dd>{vnd(order.subtotalVnd)}</dd>
            </div>
            <div>
              <dt>Phí giao hàng</dt>
              <dd>{vnd(order.shippingFeeVnd)}</dd>
            </div>
            <div>
              <dt>Tổng tiền đơn</dt>
              <dd>{vnd(order.totalVnd)}</dd>
            </div>
          </dl>
        </section>
        <section className={styles.panel}>
          <h2>{showHandoff ? 'Địa chỉ và bàn giao' : 'Địa chỉ và khung giờ giao'}</h2>
          <div className={showHandoff ? styles.handoff : undefined}>
            <FactList
              items={[
                { label: 'Khung giờ', value: order.timeSlot },
                { label: 'Người nhận', value: address.recipientName },
                { label: 'Người ký nhận', value: distinctSigner },
                {
                  label: 'Điện thoại',
                  value: address.recipientPhone && (
                    <a href={`tel:${address.recipientPhone}`}>{address.recipientPhone}</a>
                  ),
                },
                {
                  label: 'Địa chỉ',
                  value: address.address,
                  hint: [
                    formatAddressRegion(address),
                    hasCoordinates(address)
                      ? `Tọa độ ${address.lat.toFixed(5)}, ${address.lng.toFixed(5)}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · '),
                  wide: true,
                },
              ]}
            />
            {showHandoff && (
              <div>
                {order.otpLocked &&
                  (farm ? (
                    <p>Mã đã khóa. Nhờ khách cấp mã mới rồi tải lại đơn.</p>
                  ) : (
                    <Command
                      endpoint={path + '/reissue'}
                      body={version}
                      label="Cấp lại mã bàn giao"
                    />
                  ))}
                {order.otp && (
                  <p>
                    Mã bàn giao <strong>{order.otp}</strong>. Chỉ cung cấp cho người giao khi đã
                    nhận hàng.
                  </p>
                )}
                {order.images.length > 0 && (
                  <div className={`${styles.deliveryPhotos} ${photos.large}`}>
                    <h3>Ảnh giao hàng</h3>
                    <PhotoLightbox photos={order.images} label="Ảnh giao hàng" />
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
        {canHandoff ||
        (!farm && order.status === 'delivered' && !order.disputeId) ||
        (!farm && order.status === 'completed' && !order.reviewId) ? (
          <section className={styles.panel}>
            {canHandoff && (
              <form
                className={styles.stack}
                id="ban-giao"
                method="post"
                onSubmit={(event) => deliver.submit(event, new FormData(event.currentTarget))}
              >
                <Control
                  name="recipientName"
                  errors={deliver.fields}
                  label="Tên người nhận"
                  required
                  minLength={2}
                  maxLength={120}
                />
                <Control
                  name="otp"
                  errors={deliver.fields}
                  label="Mã bàn giao của khách"
                  required
                  minLength={4}
                  maxLength={4}
                  inputMode="numeric"
                />
                {uploaded ? (
                  <p>Đã lưu ảnh bàn giao. Bạn có thể nhập lại mã.</p>
                ) : (
                  order.images.length < 5 && (
                    <EvidenceField
                      name="pod"
                      label="Ảnh bàn giao riêng tư"
                      required={!order.images.length}
                      max={5 - order.images.length}
                    />
                  )
                )}
                <Feedback error={deliver.error} />
                <Button type="submit" busy={deliver.isPending}>
                  Ghi nhận bàn giao
                </Button>
              </form>
            )}
            {!farm && order.status === 'delivered' && !order.disputeId && (
              <OpenRetailDispute orderId={order.id} />
            )}
            {!farm && order.status === 'completed' && !order.reviewId && (
              <ReviewForm retailOrderId={order.id} artisanName={order.farmName} />
            )}
          </section>
        ) : null}
      </DetailLayout>
    </div>
  );
}
