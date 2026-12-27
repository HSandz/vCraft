import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ThreadAction } from '../messaging/thread-action';
import { CopyOrderCode, retailCodeLabel } from './order-code';
import { OpenRetailDispute } from './disputes';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Select } from '../../components/controls';
import { FactList } from '../../components/fact-list';
import { PhotoLightbox } from '../../components/photo-lightbox';
import { Stepper } from '../../components/stepper';
import { ActionLink, Button, Notice, StatusPill } from '../../components/ui';
import photos from '../quotations/photos.module.css';
import { DetailLayout } from '../workspace/detail-layout';
import { apiFetch } from '../../lib/api';
import { dateTime, unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import { farmAccess, useSession } from '../auth/api';
import { formatAddressRegion, hasCoordinates } from '../auth/address-format';
import { Protected } from '../auth/pages';
import { EvidenceField, evidenceFiles, vnd } from '../payments/commercial';
import { ReviewForm } from '../reviews/components';
import { uploadEvidence } from '../workspace/api';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { PageStatusHeader } from '../workspace/page-status';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  cartKey,
  deliverRetailOrder,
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

const RETAIL_STEP_KEYS = new Set<string>(RETAIL_ORDER_STEPS.map((step) => step.key));

type RetailFilterKey =
  'all' | 'pending_payment' | 'processing' | 'delivered' | 'completed' | 'closed';

const RETAIL_FILTERS: { key: RetailFilterKey; label: string; statuses?: readonly string[] }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'pending_payment', label: 'Chờ thanh toán', statuses: ['pending_payment'] },
  { key: 'processing', label: 'Đang xử lý', statuses: ['confirmed', 'preparing', 'in_transit'] },
  { key: 'delivered', label: 'Chờ kiểm nhận', statuses: ['delivered'] },
  { key: 'completed', label: 'Hoàn tất', statuses: ['completed'] },
  { key: 'closed', label: 'Khiếu nại / Hủy', statuses: ['disputed', 'refunded', 'cancelled'] },
];

function matchesRetailFilter(status: string, filter: string): boolean {
  if (!filter || filter === 'all') return true;
  const bucket = RETAIL_FILTERS.find((item) => item.key === filter);
  if (bucket?.statuses) return bucket.statuses.includes(status);
  return status === filter;
}

function useReorder() {
  const client = useQueryClient();
  const user = useSession().data?.user;
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (
      order: Pick<RetailOrder, 'id' | 'thumbnail'> & { items?: RetailDetail['items'] },
    ) => {
      const items =
        order.items ?? (await apiFetch<RetailDetail>('/api/retail-orders/' + order.id)).items;
      let latestCart: Cart | null = null;
      let addedCount = 0;
      let failedCount = 0;
      for (const item of items) {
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
          action: { label: 'Thanh toán', onClick: () => navigate('/thanh-toan') },
          cancel: { label: 'Xem giỏ', onClick: () => navigate('/gio-hang') },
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
  const [params, setParams] = useSearchParams();
  const activeFilter =
    RETAIL_FILTERS.find((item) => item.key === params.get('trang-thai'))?.key ?? 'all';
  const query = useWorkspaceQuery<{ items: RetailOrder[] }>(
    farm ? '/api/my/retail-orders' : '/api/retail-orders',
  );
  const setFilter = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === 'all') next.delete('trang-thai');
    else next.set('trang-thai', key);
    setParams(next, { replace: true });
  };
  return (
    <section className={styles.panel}>
      <QueryContent
        query={query}
        empty={(data) => !data.items.length}
        emptyTitle="Chưa có đơn bán lẻ"
        next={
          farm ? (
            'Đơn mua của khách sẽ xuất hiện ở đây.'
          ) : (
            <ActionLink to="/hoa?kenh=retail">Xem danh mục hoa</ActionLink>
          )
        }
      >
        {({ items }) => {
          const options = RETAIL_FILTERS.map((item) => ({
            ...item,
            count: items.filter((order) => matchesRetailFilter(order.status, item.key)).length,
          }));
          const filtered = items.filter((order) => matchesRetailFilter(order.status, activeFilter));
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
              {filtered.length ? (
                <DataTable
                  key={activeFilter}
                  pageSize={20}
                  label={farm ? 'Danh sách đơn bán lẻ' : 'Danh sách đơn mua lẻ'}
                  rows={filtered}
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
            </>
          );
        }}
      </QueryContent>
    </section>
  );
}
function ReorderButton({ order }: { order: RetailOrder }) {
  const reorder = useReorder();
  return (
    <Button
      type="button"
      tone="secondary"
      busy={reorder.isPending}
      onClick={() => reorder.mutate(order)}
    >
      Mua lại
    </Button>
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
  const reorder = useReorder();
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
  const action =
    farm && order.status === 'confirmed' ? (
      <Command endpoint={path + '/prepare'} label="Chuẩn bị đơn" body={version} primary />
    ) : farm && order.status === 'preparing' ? (
      <Command endpoint={path + '/dispatch'} label="Bắt đầu giao" body={version} primary />
    ) : farm && !order.otpLocked && order.status === 'in_transit' ? (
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
  const awaitingPayment = !farm && order.status === 'pending_payment' && order.payment;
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
              {!farm && order.status === 'completed' && (
                <Button
                  type="button"
                  tone="secondary"
                  busy={reorder.isPending}
                  onClick={() => reorder.mutate(order)}
                >
                  Mua lại
                </Button>
              )}
              {sampleItems.map((i) => (
                <ActionLink
                  key={i.id}
                  tone="secondary"
                  to={'/yeu-cau-bao-gia/tao?tu-don-mau=' + order.id + '&dong=' + i.id}
                >
                  Đặt sỉ giống hoa này{order.items.length > 1 ? ': ' + i.titleSnapshot : ''}
                </ActionLink>
              ))}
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
        {awaitingPayment && (
          <section className={styles.panel} aria-labelledby="payment-title">
            <h2 id="payment-title">Thanh toán đơn hàng</h2>
            <PaymentBox payment={awaitingPayment} />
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
        {order.overdue && !farm && (
          <Notice tone="warning" title="Đơn đã quá hẹn giao">
            {order.canCancel ? 'Bạn có thể hủy đơn. ' : ''}
            {order.status === 'in_transit'
              ? 'Nhắn nhà vườn để hỏi thời gian giao.'
              : 'Đơn trễ hẹn 3 ngày mà chưa đi giao sẽ tự hủy.'}
          </Notice>
        )}
        {farm && order.codFeeVnd && (
          <Notice tone="info" title={`Thu ${vnd(order.totalVnd)} tiền mặt khi giao`}>
            Phí sàn {vnd(order.codFeeVnd)} sẽ trừ vào ví nhà vườn khi đơn hoàn tất.
          </Notice>
        )}
        {RETAIL_STEP_KEYS.has(order.status) && (
          <section className={styles.panel} aria-label="Tiến trình đơn hàng">
            <Stepper
              steps={RETAIL_ORDER_STEPS}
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
                cell: (item) =>
                  item.titleSnapshot + (item.batchCode ? ', lô ' + item.batchCode : ''),
              },
              {
                key: 'quantity',
                header: 'Số lượng',
                numeric: true,
                cell: (item) => `${item.quantity} ${unitName[item.unitSnapshot]}`,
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
          {order.payment && !awaitingPayment && <PaymentBox payment={order.payment} />}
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
        {(farm && !order.otpLocked && order.status === 'in_transit') ||
        (!farm && order.status === 'delivered' && !order.disputeId) ||
        (!farm && order.status === 'completed' && !order.reviewId) ? (
          <section className={styles.panel}>
            {farm && !order.otpLocked && order.status === 'in_transit' && (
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
