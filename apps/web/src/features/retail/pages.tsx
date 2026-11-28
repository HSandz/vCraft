import { ThreadAction } from '../messaging/thread-action';
import { OpenRetailDispute } from './disputes';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router';
import { ActionLink, Button, Empty } from '../../components/ui';
import { dateTime, unitName } from '../../lib/format';
import { addressKey, getAddresses, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import {
  EvidenceField,
  EvidencePhotos,
  evidenceFiles,
  post,
  uploadEvidence,
  vnd,
} from '../payments/commercial';
import { ReviewForm } from '../reviews/components';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  cartKey,
  retailStates,
  saveCartItem,
  useCart,
  type CartItem,
  type RetailDetail,
  type RetailOrder,
  type RetailPayment,
} from './api';
import styles from './retail.module.css';

const slots = ['04:00-07:00', '08:00-11:00', '14:00-17:00', '18:00-21:00'];
const providers = {
  vietqr: 'VietQR',
  vnpay: 'VNPay',
  momo: 'MoMo',
  cod: 'Thanh toán khi nhận (COD)',
};

export function CartPage() {
  const query = useCart();
  const user = useSession().data?.user;
  const canBuy = !user || user.role === 'buyer';
  return (
    <Workspace title="Giỏ hàng">
      {canBuy ? (
        <QueryContent
          query={query}
          empty={(cart) => !cart.groups.length}
          emptyTitle="Giỏ hàng đang trống"
          next="Xem hoa đang bán lẻ trong danh mục."
        >
          {(cart) => (
            <div className={styles.stack}>
              {cart.groups.map((group) => (
                <section className={styles.panel} key={group.artisanId}>
                  <h2>
                    <Link to={'/nha-vuon/' + group.farmSlug}>{group.farmName}</Link>
                  </h2>
                  <p>{group.cutoffHint}</p>
                  <ul className={styles.items}>
                    {group.items.map((item) => (
                      <CartLine key={item.variantId} item={item} />
                    ))}
                  </ul>
                  <p>
                    Tạm tính {vnd(group.subtotalVnd)} · Phí giao dự kiến {vnd(group.shippingFeeVnd)}
                  </p>
                </section>
              ))}
              <section className={styles.panel}>
                <h2>Tổng dự kiến {vnd(cart.totalVnd)}</h2>
                <ActionLink to={user ? '/thanh-toan' : '/dang-nhap?tiep-tuc=%2Fthanh-toan'}>
                  Tiếp tục thanh toán
                </ActionLink>
              </section>
            </div>
          )}
        </QueryContent>
      ) : (
        <Empty title="Giỏ hàng dành cho khách mua">Dùng tài khoản khách mua để đặt hoa.</Empty>
      )}
      <ActionLink to="/hoa" quiet>
        Xem danh mục hoa
      </ActionLink>
    </Workspace>
  );
}

function CartLine({ item }: { item: CartItem }) {
  const client = useQueryClient();
  const write = useWrite(
    (quantity: number) => saveCartItem({ variantId: item.variantId, quantity }),
    () => {
      void client.invalidateQueries({ queryKey: cartKey });
    },
  );
  const capacity = Math.min(item.stockQty, item.batchAvailable ?? item.stockQty);
  return (
    <li>
      <Link to={'/hoa/' + item.productSlug}>
        {item.productName} · {item.label}
      </Link>
      <p>
        {item.currentPrice && `${vnd(item.currentPrice)}/${unitName[item.unit]}`}
        {item.isSampleBox && ' · Hộp mẫu'} ·{' '}
        {item.available ? `Còn ${capacity.toLocaleString('vi-VN')}` : 'Tạm ngừng bán'}
      </p>
      <form
        className={styles.controls}
        method="post"
        onSubmit={(event) =>
          write.submit(event, Number(new FormData(event.currentTarget).get('quantity')))
        }
      >
        <Control
          type="number"
          name="quantity"
          label="Số lượng"
          min={1}
          max={1_000_000}
          key={item.quantity}
          defaultValue={item.quantity}
          required
          disabled={write.isPending || !item.available}
        />
        <Button type="submit" tone="secondary" disabled={write.isPending || !item.available}>
          Cập nhật
        </Button>
        <Button
          type="button"
          tone="quiet"
          disabled={write.isPending}
          onClick={() => write.mutate(0)}
        >
          Bỏ khỏi giỏ
        </Button>
      </form>
      <Feedback error={write.error} />
    </li>
  );
}

interface CheckoutResult {
  orders: RetailOrder[];
  payment: RetailPayment | null;
}
export function CheckoutPage() {
  return (
    <Protected roles={['buyer']} active>
      <Workspace title="Thanh toán">
        <Checkout />
      </Workspace>
    </Protected>
  );
}
function Checkout() {
  const user = useSession().data!.user!;
  const addresses = useQuery({ queryKey: addressKey(user.id), queryFn: getAddresses });
  const cart = useCart();
  const client = useQueryClient();
  const write = useWrite(
    (values: FormData) =>
      post<CheckoutResult>('/api/cart/checkout', {
        addressId: values.get('addressId'),
        timeSlot: values.get('timeSlot'),
        paymentMethod: values.get('paymentMethod'),
      }),
    () => {
      void client.invalidateQueries({ queryKey: cartKey });
    },
  );
  if (write.data)
    return (
      <section className={styles.panel}>
        <h2>Đã tạo {write.data.orders.length} đơn bán lẻ</h2>
        {write.data.payment && <PaymentBox payment={write.data.payment} />}
        <ul>
          {write.data.orders.map((item) => (
            <li key={item.id}>
              <Link to={'/don-mua/' + item.id}>
                {item.code} · {vnd(item.totalVnd)}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <QueryContent query={cart} empty={(data) => !data.count} emptyTitle="Giỏ hàng đang trống">
      {(data) => (
        <section className={styles.panel}>
          <QueryContent
            query={addresses}
            empty={(list) => !list.length}
            emptyTitle="Chưa có địa chỉ giao"
          >
            {(list) => (
              <form
                className={styles.stack}
                method="post"
                onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
              >
                <Control
                  as="select"
                  name="addressId"
                  label="Địa chỉ đã lưu"
                  defaultValue={list.find((a) => a.isDefault)?.id}
                  required
                >
                  {list.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} · {a.address}, {a.ward}
                    </option>
                  ))}
                </Control>
                <Control as="select" name="timeSlot" label="Khung giờ giao" required>
                  {slots.map((slot) => (
                    <option key={slot}>{slot}</option>
                  ))}
                </Control>
                <Control as="select" name="paymentMethod" label="Phương thức thanh toán" required>
                  {Object.entries(providers).map(([key, text]) => (
                    <option
                      key={key}
                      value={key}
                      disabled={
                        key === 'cod' &&
                        (BigInt(data.totalVnd) > 2_000_000n ||
                          data.groups.some((g) => !g.codEnabled))
                      }
                    >
                      {text}
                    </option>
                  ))}
                </Control>
                <p>
                  Tiền hoa và giao hàng được chia theo nhà vườn. Tổng thanh toán{' '}
                  {vnd(data.totalVnd)}.
                </p>
                {!user.emailVerifiedAt && (
                  <p>
                    <Link to="/xac-minh-email">Xác minh email</Link> để thanh toán.
                  </p>
                )}
                <Feedback error={write.error} />
                <Button type="submit" busy={write.isPending} disabled={!user.emailVerifiedAt}>
                  Đặt mua · {vnd(data.totalVnd)}
                </Button>
              </form>
            )}
          </QueryContent>
          <p>
            <Link to="/tai-khoan">Quản lý địa chỉ giao hàng</Link>
          </p>
        </section>
      )}
    </QueryContent>
  );
}

function PaymentBox({ payment }: { payment: RetailPayment }) {
  const simulate = useWrite(() => post('/api/payments/' + payment.id + '/simulate'));
  return (
    <section className={styles.payment}>
      <p>
        {providers[payment.provider]} · {vnd(payment.amountVnd)} · Hạn {dateTime(payment.expiresAt)}
      </p>
      <p>
        Mã thanh toán <strong>{payment.paymentRef}</strong>
      </p>
      {payment.qrImage && (
        <img src={payment.qrImage} alt="Mã VietQR thanh toán nhóm đơn" width={180} height={180} />
      )}
      {payment.checkoutUrl && <a href={payment.checkoutUrl}>Mở cổng thanh toán</a>}
      {payment.sandbox && !simulate.isSuccess && (
        <Button type="button" onClick={() => simulate.mutate(undefined)} busy={simulate.isPending}>
          Mô phỏng thanh toán
        </Button>
      )}
      <Feedback
        error={simulate.error}
        success={simulate.isSuccess ? 'Đã ghi nhận thanh toán.' : undefined}
      />
    </section>
  );
}

export function RetailOrdersPage() {
  return (
    <Protected roles={['buyer']} active>
      <Workspace title="Đơn mua">
        <RetailList />
      </Workspace>
    </Protected>
  );
}
export function FarmRetailPage() {
  const { id } = useParams();
  return (
    <Protected roles={['artisan', 'artisan_staff']} active>
      <Workspace title="Đơn bán lẻ">
        {id ? (
          <OrderPane key={id} id={id} farm />
        ) : (
          <>
            <CodForm />
            <RetailList farm />
          </>
        )}
      </Workspace>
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
    <li>
      <Link to={(farm ? '/quan-ly/don-ban-le/' : '/don-mua/') + order.id}>
        {order.code} · {order.farmName}
      </Link>
      <p>
        {retailStates[order.status]} · {vnd(order.totalVnd)}
        {order.isSampleOrder && ' · Hộp mẫu'}
      </p>
    </li>
  );
}
function CodForm() {
  const user = useSession().data?.user;
  const query = useWorkspaceQuery<{ codEnabled: boolean }>(
    '/api/my/retail-cod',
    user?.role === 'artisan',
  );
  if (user?.role !== 'artisan') return null;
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
    <Protected roles={['buyer']} active>
      <Workspace title="Chi tiết đơn mua">
        <OrderPane key={id} id={id} />
      </Workspace>
    </Protected>
  );
}
function OrderPane({ id, farm = false }: { id: string; farm?: boolean }) {
  const query = useWorkspaceQuery<RetailDetail>('/api/retail-orders/' + id);
  return (
    <QueryContent query={query}>
      {(order) => <OrderContent order={order} farm={farm} />}
    </QueryContent>
  );
}
function OrderContent({ order, farm }: { order: RetailDetail; farm: boolean }) {
  const address = order.deliveryAddressSnapshot;
  const path = '/api/retail-orders/' + order.id;
  const version = { version: order.version };
  const deliver = useWrite(async (values: FormData) => {
    await uploadEvidence('retail-pod', order.id, evidenceFiles(values, 'pod'));
    return post(path + '/deliver', {
      ...version,
      recipientName: values.get('recipientName'),
      otp: values.get('otp'),
    });
  });
  return (
    <section className={styles.panel}>
      <h2>
        {order.code} · {order.farmName}
      </h2>
      <p>
        {retailStates[order.status]}
        {order.isSampleOrder && ' · Hộp mẫu'} · Tổng {vnd(order.totalVnd)}
      </p>
      <p>
        Giao {order.timeSlot} · {address.recipientName}, {address.address}, {address.ward},{' '}
        {address.district}
      </p>
      <ul className={styles.items}>
        {order.items.map((item) => (
          <li key={item.variantId}>
            {item.titleSnapshot} · {item.quantity} {unitName[item.unitSnapshot]} ·{' '}
            {vnd(item.lineTotalVnd)}
          </li>
        ))}
      </ul>
      {order.payment && <PaymentBox payment={order.payment} />}
      {order.otp && (
        <p>
          Mã bàn giao <strong>{order.otp}</strong>. Chỉ cung cấp cho người giao khi đã nhận hàng.
        </p>
      )}
      {order.inspectionEndsAt && order.status === 'delivered' && (
        <p>Hạn kiểm nhận {dateTime(order.inspectionEndsAt)}.</p>
      )}
      {order.recipientName && <p>Người nhận {order.recipientName}</p>}
      <ThreadAction
        context={{ contextType: 'order_thread', contextId: order.id }}
        label={farm ? 'Nhắn tin với khách mua' : 'Nhắn tin với nhà vườn'}
      />
      <EvidencePhotos photos={order.images} label="Ảnh bàn giao" />
      {farm && order.status === 'confirmed' && (
        <Command endpoint={path + '/prepare'} label="Chuẩn bị đơn" body={version} />
      )}
      {farm && order.status === 'preparing' && (
        <Command endpoint={path + '/dispatch'} label="Bắt đầu giao" body={version} />
      )}
      {farm && order.status === 'in_transit' && (
        <form
          className={styles.stack}
          method="post"
          onSubmit={(event) => deliver.submit(event, new FormData(event.currentTarget))}
        >
          <Control
            name="recipientName"
            label="Tên người nhận"
            required
            minLength={2}
            maxLength={120}
          />
          <Control
            name="otp"
            label="Mã bàn giao của khách"
            required
            minLength={4}
            maxLength={4}
            inputMode="numeric"
          />
          <EvidenceField
            name="pod"
            label="Ảnh bàn giao riêng tư"
            required={!order.images.length}
            max={5}
          />
          <Feedback error={deliver.error} />
          <Button type="submit" busy={deliver.isPending}>
            Ghi nhận bàn giao
          </Button>
        </form>
      )}
      {!farm && order.status === 'delivered' && (
        <Command
          endpoint={path + '/confirm'}
          label="Xác nhận đã nhận hàng"
          body={version}
          confirm="Sau xác nhận, hệ thống sẽ quyết toán đơn cho nhà vườn."
        />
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
          {!order.reviewId && <ReviewForm retailOrderId={order.id} artisanName={order.farmName} />}
          {order.isSampleOrder && (
            <ActionLink to={'/yeu-cau-bao-gia/tao?tu-don-mau=' + order.id}>
              Đặt sỉ giống hoa này
            </ActionLink>
          )}
        </>
      )}
    </section>
  );
}

interface Dashboard {
  rfqs: { id: string; title: string; code: string }[];
  deposits: { id: string; title: string; code: string }[];
  wholesaleDeliveries: { id: string; title: string; code: string }[];
  retailDeliveries: RetailOrder[];
  upcomingTours?: {
    id: string;
    code: string;
    status: string;
    guests: number;
    totalVnd: string;
    experienceTitle: string;
    farmName: string;
    visitDate: string;
    startTime: string;
    endTime: string;
  }[];
  spendVnd: string;
}
export function BuyerDashboardPage() {
  return (
    <Protected roles={['buyer']} active>
      <Workspace title="Tổng quan mua hàng">
        <BuyerDashboard />
      </Workspace>
    </Protected>
  );
}
function BuyerDashboard() {
  const query = useWorkspaceQuery<Dashboard>('/api/my/buyer-dashboard');
  const location = useLocation();
  return (
    <div className={styles.stack} key={location.key}>
      <nav className={styles.controls} aria-label="Lối tắt mua hàng">
        {Object.entries({
          '/gio-hang': 'Giỏ hàng',
          '/don-hang': 'Đơn sỉ',
          '/don-mua': 'Đơn mua',
          '/ve-tham-quan': 'Vé tham quan',
          '/khieu-nai': 'Khiếu nại',
          '/hop-thu': 'Hộp thư',
        }).map(([to, label]) => (
          <ActionLink key={to} to={to} quiet>
            {label}
          </ActionLink>
        ))}
      </nav>
      <QueryContent query={query}>
        {(data) => (
          <div className={styles.dashboard}>
            <section className={styles.panel}>
              <h2>Chi tiêu đã thanh toán</h2>
              <strong>{vnd(data.spendVnd)}</strong>
            </section>
            {[
              {
                title: 'Yêu cầu chờ bạn xem chào giá',
                path: '/yeu-cau-bao-gia/',
                entries: data.rfqs,
              },
              { title: 'Đơn sỉ chờ đặt cọc', path: '/don-hang/', entries: data.deposits },
              {
                title: 'Đơn sỉ chờ kiểm nhận',
                path: '/don-hang/',
                entries: data.wholesaleDeliveries,
              },
            ].map((group) => (
              <section key={group.title} className={styles.panel}>
                <h2>{group.title}</h2>
                {group.entries.length ? (
                  <ul>
                    {group.entries.map((item) => (
                      <li key={item.id}>
                        <Link to={group.path + item.id}>
                          {item.code} · {item.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Chưa có đơn cần xử lý.</p>
                )}
              </section>
            ))}
            <section className={styles.panel}>
              <h2>Đơn lẻ chờ kiểm nhận</h2>
              {data.retailDeliveries.length ? (
                <ul>
                  {data.retailDeliveries.map((order) => (
                    <OrderLink key={order.id} order={order} />
                  ))}
                </ul>
              ) : (
                <p>Chưa có đơn cần kiểm nhận.</p>
              )}
            </section>
            <section className={styles.panel}>
              <h2>Vé tham quan sắp tới</h2>
              {data.upcomingTours?.length ? (
                <ul>
                  {data.upcomingTours.map((tour) => (
                    <li key={tour.id}>
                      <Link to={'/ve-tham-quan/' + tour.code}>
                        {tour.code} · {tour.experienceTitle}
                      </Link>
                      <p>
                        {tour.farmName} · {tour.visitDate} ({tour.startTime}–{tour.endTime}) ·{' '}
                        {tour.guests} khách
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Chưa có lịch tham quan sắp tới.</p>
              )}
            </section>
          </div>
        )}
      </QueryContent>
    </div>
  );
}
