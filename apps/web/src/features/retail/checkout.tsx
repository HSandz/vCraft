import { useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { AddressForm } from '../auth/account-profile';
import { Drawer } from '../../components/drawer';
import { Radio } from '../../components/controls';
import { EmptyState } from '../../components/empty-state';
import { Stepper } from '../../components/stepper';
import { ActionLink, Button, ErrorState, Loading, Notice } from '../../components/ui';
import { unitName } from '../../lib/format';
import { addressKey, getAddresses, useSession, type SavedAddress } from '../auth/api';
import { ApiError } from '../../lib/api';
import { Protected } from '../auth/pages';
import { post, vnd } from '../payments/commercial';
import { usePaymentMethods } from '../payments/sepay-transfer';
import { Feedback, useWrite } from '../workspace/forms';
import {
  RETAIL_CHECKOUT_STEPS,
  cartKey,
  cartSaveKey,
  COD_LIMIT_VND,
  deliverySlots,
  paymentMethods,
  useCart,
  type Cart,
  type PaymentMethod,
  type RetailOrder,
  type RetailPayment,
} from './api';
import styles from './checkout.module.css';
import { PaymentBox } from './payment-box';

interface CheckoutResult {
  orders: RetailOrder[];
  payment: RetailPayment | null;
}

export function CheckoutPage() {
  return (
    <Protected roles={['member']}>
      <div className={styles.page}>
        <title>Thanh toán · vBloom</title>
        <h1>Thanh toán</h1>
        <Checkout />
      </div>
    </Protected>
  );
}

function Checkout() {
  const user = useSession().data!.user!;
  const addresses = useQuery({ queryKey: addressKey(user.id), queryFn: getAddresses });
  const cart = useCart();
  const client = useQueryClient();
  const [slot, setSlot] = useState(deliverySlots[0]!);
  const [chosen, setChosen] = useState<string>();
  const location = useLocation();
  const navigate = useNavigate();
  const editor = (location.state as { addressEditor?: string } | null)?.addressEditor;
  const openEditor = (item: SavedAddress | 'new') =>
    void navigate(location.pathname + location.search, {
      state: { addressEditor: item === 'new' ? 'new' : item.id },
      preventScrollReset: true,
    });
  const methods = usePaymentMethods();
  const sepayOn = methods.data?.sepay === true;
  const [picked, setMethod] = useState<PaymentMethod>();
  // SePay là mặc định khi đã cấu hình; người mua vẫn đổi được.
  const method: PaymentMethod =
    picked && (picked !== 'sepay' || sepayOn) ? picked : sepayOn ? 'sepay' : 'vietqr';
  const list = addresses.data ?? [];
  const address = chosen
    ? list.find((a) => a.id === chosen)
    : (list.find((a) => a.isDefault) ?? list[0]);
  const write = useWrite(
    (values: FormData) =>
      post<CheckoutResult>('/api/cart/checkout', {
        addressId: values.get('addressId'),
        revision: cart.data?.revision,
        addressSnapshot:
          address &&
          JSON.stringify([
            address.recipientName,
            address.recipientPhone,
            address.address,
            address.ward,
            address.district,
          ]),
        timeSlot: values.get('timeSlot'),
        paymentMethod: values.get('paymentMethod'),
      }).catch(async (error: unknown) => {
        if (error instanceof ApiError && error.status === 409)
          await Promise.all([cart.refetch(), addresses.refetch()]);
        throw error;
      }),
    () => void client.invalidateQueries({ queryKey: cartKey }),
  );
  // Giỏ còn đang lưu hoặc đang tải lại thì tổng tiền trên trang chưa chắc đúng.
  const cartBusy = useIsMutating({ mutationKey: cartSaveKey }) > 0 || cart.isFetching;

  if (write.data) return <Placed result={write.data} />;
  if (cart.isPending || addresses.isPending) return <Loading label="Đang tải thông tin đặt mua…" />;
  if (cart.isError) return <ErrorState error={cart.error} retry={() => void cart.refetch()} />;
  if (addresses.isError)
    return <ErrorState error={addresses.error} retry={() => void addresses.refetch()} />;
  if (!cart.data.count)
    return (
      <EmptyState
        title="Giỏ hàng đang trống"
        icon="shoppingBag"
        action={<ActionLink to="/hoa?kenh=retail">Xem hoa đang bán lẻ</ActionLink>}
      />
    );
  const editing = editor === 'new' ? 'new' : list.find((a) => a.id === editor);
  const close = () => {
    if (editor) void navigate(-1);
  };
  return (
    <>
      <Stepper
        steps={RETAIL_CHECKOUT_STEPS}
        current="checkout"
        label="Ba bước đặt hoa bán lẻ"
        className={styles.stepper}
      />
      <Drawer
        open={!!editing}
        onClose={close}
        title={editing === 'new' ? 'Thêm địa chỉ giao hàng' : 'Sửa địa chỉ giao hàng'}
      >
        {editing && (
          <AddressForm
            item={editing === 'new' ? undefined : editing}
            deleting={false}
            onCancel={close}
            onSaved={(saved) => {
              setChosen(saved.id);
              close();
              void client.invalidateQueries({ queryKey: addressKey(user.id) });
            }}
          />
        )}
      </Drawer>
      <form
        className={styles.layout}
        method="post"
        onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
      >
        <a href="#order-summary" className={styles.liveTotal}>
          {cart.data.groups.length} nhà vườn · Xem đơn <strong>{vnd(cart.data.totalVnd)}</strong>
        </a>
        <div className={styles.steps}>
          <Addresses list={list} address={address} select={setChosen} edit={openEditor} />
          <fieldset className={styles.step}>
            <legend>Khung giờ giao</legend>
            <p>Chọn giờ mong muốn. Nhà vườn sẽ xác nhận ngày giao.</p>
            <div className={styles.slots}>
              {deliverySlots.map((time) => (
                <label key={time} className={styles.slot}>
                  <Radio
                    name="timeSlot"
                    value={time}
                    checked={slot === time}
                    onChange={() => setSlot(time)}
                    required
                  />
                  <span>{time}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Methods cart={cart.data} method={method} setMethod={setMethod} sepayOn={sepayOn} />
        </div>
        <Summary cart={cart.data}>
          <div className={styles.recap} aria-live="polite">
            {address ? (
              <>
                <strong>{address.recipientName}</strong>
                <span>{[address.address, address.ward, address.district].join(', ')}</span>
              </>
            ) : (
              <span>Chọn địa chỉ giao hàng để đặt mua.</span>
            )}
            <strong>
              {slot} · {paymentMethods[method].label}
            </strong>
            <span>{cart.data.groups[0]?.cutoffHint} Ngày giao cụ thể chờ nhà vườn xác nhận.</span>
          </div>
          {!user.emailVerifiedAt && (
            <Notice tone="warning">
              <Link to="/xac-minh-email">Xác minh email</Link> để đặt mua.
            </Notice>
          )}
          {write.error instanceof ApiError && write.error.details.code === 'OWN_FARM' ? (
            <Notice tone="error">
              Giỏ hàng có sản phẩm của chính nhà vườn bạn nên không thể đặt mua. Hãy bỏ sản phẩm đó
              khỏi giỏ rồi thử lại.
            </Notice>
          ) : (
            <Feedback error={write.error} />
          )}
          <Button
            type="submit"
            busy={write.isPending}
            disabled={!user.emailVerifiedAt || cartBusy || !address || addresses.isFetching}
          >
            Đặt mua · {vnd(cart.data.totalVnd)}
          </Button>
          <Link to="/gio-hang" className={styles.back}>
            Quay lại giỏ hàng
          </Link>
        </Summary>
      </form>
    </>
  );
}

function Addresses({
  list,
  address,
  select,
  edit,
}: {
  list: SavedAddress[];
  address?: SavedAddress;
  select: (id: string) => void;
  edit: (item: SavedAddress | 'new') => void;
}) {
  return (
    <fieldset className={styles.step}>
      <legend>Địa chỉ giao hàng</legend>
      <div className={styles.cards}>
        {list.map((item) => (
          <label key={item.id} className={styles.card}>
            <Radio
              name="addressId"
              value={item.id}
              checked={item.id === address?.id}
              onChange={() => select(item.id)}
              required
            />
            <span>
              <strong>{item.label}</strong>
              <span>
                {item.recipientName} · {item.recipientPhone}
              </span>
              <span>
                {item.address}, {item.ward}, {item.district}
              </span>
            </span>
          </label>
        ))}
      </div>
      {address && (
        <Button type="button" tone="quiet" onClick={() => edit(address)}>
          Sửa địa chỉ
        </Button>
      )}
      <Button type="button" tone="quiet" onClick={() => edit('new')}>
        Thêm địa chỉ giao hàng
      </Button>
    </fieldset>
  );
}

function Methods({
  cart,
  method,
  setMethod,
  sepayOn,
}: {
  cart: Cart;
  method: PaymentMethod;
  setMethod: (key: PaymentMethod) => void;
  sepayOn: boolean;
}) {
  const overLimit = BigInt(cart.totalVnd) > COD_LIMIT_VND;
  const refusing = cart.groups.filter((group) => !group.codEnabled);
  const codBlocked = overLimit
    ? `Không dùng được: tổng đơn trên ${vnd(COD_LIMIT_VND.toString())}.`
    : refusing.length
      ? `Không dùng được: ${refusing.map((group) => group.farmName).join(', ')} chưa nhận COD.`
      : '';
  return (
    <fieldset className={styles.step}>
      <legend>Phương thức thanh toán</legend>
      <div className={styles.cards}>
        {(Object.keys(paymentMethods) as PaymentMethod[])
          .filter((key) => key !== 'sepay' || sepayOn)
          .map((key) => {
            const blocked = key === 'cod' && codBlocked;
            return (
              <label key={key} className={styles.card}>
                <Radio
                  name="paymentMethod"
                  value={key}
                  checked={method === key}
                  onChange={() => setMethod(key)}
                  disabled={Boolean(blocked)}
                  required
                />
                <span>
                  <strong>{paymentMethods[key].label}</strong>
                  <span>{blocked || paymentMethods[key].note}</span>
                </span>
              </label>
            );
          })}
      </div>
    </fieldset>
  );
}

function Summary({ cart, children }: { cart: Cart; children: React.ReactNode }) {
  return (
    <aside className={styles.summary} aria-labelledby="order-summary">
      <h2 id="order-summary">Đơn của bạn</h2>
      {cart.groups.map((group) => (
        <section key={group.artisanId} aria-label={group.farmName}>
          <h3>{group.farmName}</h3>
          <dl>
            {group.items.map((item) => (
              <div key={item.variantId + item.batchId}>
                <dt>
                  {item.productName} · {item.label}
                  {item.batchCode && ' · Lô ' + item.batchCode}
                  <span>
                    {item.quantity.toLocaleString('vi-VN')} {unitName[item.unit]}
                  </span>
                </dt>
                <dd>
                  {item.currentPrice &&
                    vnd((BigInt(item.currentPrice) * BigInt(item.quantity)).toString())}
                </dd>
              </div>
            ))}
            <div>
              <dt>Phí giao dự kiến</dt>
              <dd>{vnd(group.shippingFeeVnd)}</dd>
            </div>
          </dl>
        </section>
      ))}
      <p className={styles.total}>
        <span>Tổng thanh toán</span>
        <strong>{vnd(cart.totalVnd)}</strong>
      </p>
      <p className={styles.hint}>
        Mỗi nhà vườn là một đơn riêng; tiền hoa và phí giao được chia theo từng đơn.
      </p>
      {children}
    </aside>
  );
}

function Placed({ result }: { result: CheckoutResult }) {
  return (
    <>
      <Stepper
        steps={RETAIL_CHECKOUT_STEPS}
        current="done"
        finished
        label="Ba bước đặt hoa bán lẻ"
        className={styles.stepper}
      />
      <section className={styles.step} aria-labelledby="placed">
        <h2 id="placed">Đã tạo {result.orders.length} đơn bán lẻ</h2>
        {result.payment && <PaymentBox payment={result.payment} />}
        <ul>
          {result.orders.map((item) => (
            <li key={item.id}>
              <Link to={'/don-mua/' + item.id} className={styles.back}>
                {item.code} · {vnd(item.totalVnd)}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
