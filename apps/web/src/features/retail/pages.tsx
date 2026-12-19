import { useState } from 'react';
import { ThreadAction } from '../messaging/thread-action';
import { OpenRetailDispute } from './disputes';
import { Link, useParams } from 'react-router';
import { ActionLink, Button, StatusPill } from '../../components/ui';
import { unitName } from '../../lib/format';
import { farmAccess, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { EvidenceField, EvidencePhotos, evidenceFiles, vnd } from '../payments/commercial';
import { ReviewForm } from '../reviews/components';
import { uploadEvidence } from '../workspace/api';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { PageStatusHeader } from '../workspace/page-status';
import { QueryContent, Workspace } from '../workspace/layout';
import { deliverRetailOrder, retailStates, type RetailDetail, type RetailOrder } from './api';
import { PaymentBox } from './payment-box';
import styles from './retail.module.css';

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
        <Workspace title="Đơn bán lẻ">
          <CodForm />
          <RetailList farm />
        </Workspace>
      )}
    </Protected>
  );
}
function RetailList({ farm = false }: { farm?: boolean }) {
  const query = useWorkspaceQuery<{ items: RetailOrder[] }>(
    farm ? '/api/my/retail-orders' : '/api/retail-orders',
  );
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
        {({ items }) => (
          <ul className={styles.items}>
            {items.map((order) => (
              <OrderLink key={order.id} order={order} farm={farm} />
            ))}
          </ul>
        )}
      </QueryContent>
    </section>
  );
}
function OrderLink({ order, farm = false }: { order: RetailOrder; farm?: boolean }) {
  return (
    <li className={styles.purchase}>
      {order.thumbnail && (
        <img loading="lazy" src={order.thumbnail} alt="" width={74} height={74} />
      )}
      <div>
        <Link to={(farm ? '/quan-ly/don-ban-le/' : '/don-mua/') + order.id}>
          <strong>
            {order.titles?.[0] ?? order.farmName}
            {(order.titles?.length ?? 0) > 1 && ` và ${order.titles!.length - 1} loại khác`}
          </strong>
          <small className={styles.orderMeta}>
            {order.farmName} · {order.code}
          </small>
        </Link>
        <p>
          <StatusPill status={order.status} label={retailStates[order.status] ?? order.status} />{' '}
          {vnd(order.totalVnd)} · {order.timeSlot}
          {order.isSampleOrder && ' · Hộp mẫu'}
        </p>
      </div>
    </li>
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
function OrderPane({ id, farm = false }: { id: string; farm?: boolean }) {
  const query = useWorkspaceQuery<RetailDetail>('/api/retail-orders/' + id);
  return (
    <Workspace
      title={query.data ? `Đơn ${query.data.code}` : 'Chi tiết đơn bán lẻ'}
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
  const deliver = useWrite(async (values: FormData) => {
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
  });
  const action =
    farm && order.status === 'confirmed' ? (
      <Command endpoint={path + '/prepare'} label="Chuẩn bị đơn" body={version} primary />
    ) : farm && order.status === 'preparing' ? (
      <Command endpoint={path + '/dispatch'} label="Bắt đầu giao" body={version} primary />
    ) : farm && !order.otpLocked && order.status === 'in_transit' ? (
      <ActionLink to="#ban-giao">Ghi nhận bàn giao</ActionLink>
    ) : !farm && order.status === 'delivered' ? (
      <Command
        endpoint={path + '/confirm'}
        label="Xác nhận đã nhận hàng"
        body={version}
        confirm="Sau xác nhận, hệ thống sẽ quyết toán đơn cho nhà vườn."
        primary
      />
    ) : undefined;
  return (
    <>
      <PageStatusHeader
        status={<StatusPill status={order.status} label={retailStates[order.status]} />}
        deadline={
          order.inspectionEndsAt && order.status === 'delivered'
            ? { label: 'Hạn kiểm nhận', at: order.inspectionEndsAt }
            : undefined
        }
        facts={[
          { label: 'Nhà vườn', value: order.farmName },
          { label: 'Tổng tiền', value: vnd(order.totalVnd) },
          ...(order.isSampleOrder ? [{ label: 'Loại đơn', value: 'Hộp mẫu' }] : []),
        ]}
        action={action}
      />
      <section className={styles.panel}>
        <h2>Địa chỉ và khung giờ giao</h2>
        <dl className={styles.deliveryFacts}>
          <dt>Khung giờ</dt>
          <dd>{order.timeSlot}</dd>
          <dt>Người nhận</dt>
          <dd>{address.recipientName}</dd>
          <dt>Điện thoại</dt>
          <dd>
            <a href={`tel:${address.recipientPhone}`}>{address.recipientPhone}</a>
          </dd>
          <dt>Địa chỉ</dt>
          <dd>
            {address.address}, {address.ward}, {address.district}
          </dd>
        </dl>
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
                item.titleSnapshot + (item.batchCode ? ' · Lô ' + item.batchCode : ''),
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
        {order.payment && <PaymentBox payment={order.payment} />}
        {order.otpLocked &&
          (farm ? (
            <p>Mã đã khóa. Nhờ khách cấp mã mới rồi tải lại đơn.</p>
          ) : (
            <Command endpoint={path + '/reissue'} body={version} label="Cấp lại mã bàn giao" />
          ))}
        {order.otp && (
          <p>
            Mã bàn giao <strong>{order.otp}</strong>. Chỉ cung cấp cho người giao khi đã nhận hàng.
          </p>
        )}
        {order.recipientName && <p>Người nhận {order.recipientName}</p>}
        <ThreadAction
          context={{ contextType: 'order_thread', contextId: order.id }}
          label={farm ? 'Nhắn tin với khách mua' : 'Nhắn tin với nhà vườn'}
        />
        <EvidencePhotos photos={order.images} label="Ảnh bàn giao" />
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
        {order.disputeId && (
          <p>
            <Link to={'/khieu-nai/ban-le/' + order.disputeId}>Xem khiếu nại</Link>
          </p>
        )}
        {!farm && order.status === 'completed' && (
          <>
            {!order.reviewId && (
              <ReviewForm retailOrderId={order.id} artisanName={order.farmName} />
            )}
            {order.items
              .filter((i) => i.isSample)
              .map((i) => (
                <ActionLink
                  key={i.id}
                  to={'/yeu-cau-bao-gia/tao?tu-don-mau=' + order.id + '&dong=' + i.id}
                >
                  Đặt sỉ giống hoa này{order.items.length > 1 ? ' · ' + i.titleSnapshot : ''}
                </ActionLink>
              ))}
          </>
        )}
      </section>
    </>
  );
}
