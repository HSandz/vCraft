import { useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Radio } from '../../components/controls';
import { Modal } from '../../components/drawer';
import { FactList } from '../../components/fact-list';
import { EmptyState } from '../../components/empty-state';
import { Icon } from '../../components/icons';
import { Stepper } from '../../components/stepper';
import {
  ActionLink,
  Button,
  ErrorState,
  Loading,
  Notice,
  Photo,
  StatusPill,
} from '../../components/ui';
import { ApiError } from '../../lib/api';
import { bundleNote, date, unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import { AddressForm } from '../auth/address-form';
import {
  buildAddressSnapshot,
  formatAddressRegion,
  formatFullAddress,
  hasCoordinates,
} from '../auth/address-format';
import { addressKey, getAddresses, useSession, type SavedAddress } from '../auth/api';
import { Protected } from '../auth/pages';
import { vnd } from '../payments/commercial';
import { PaymentLogo } from '../payments/payment-logo';
import { usePaymentMethods } from '../payments/sepay-transfer';
import { Feedback, useWrite } from '../workspace/forms';
import {
  RETAIL_CHECKOUT_STEPS,
  cartKey,
  cartSaveKey,
  checkoutCart,
  COD_LIMIT_VND,
  deliverySlots,
  paymentMethods,
  retailStates,
  useCart,
  type Cart,
  type CheckoutResult,
  type PaymentMethod,
} from './api';
import styles from './checkout.module.css';
import { PaymentBox } from './payment-box';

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
  const checkoutFormId = useId();
  const addressModalFormId = useId();
  const [addressSaving, setAddressSaving] = useState(false);
  const [slot, setSlot] = useState(deliverySlots[0]!);
  const [chosen, setChosen] = useState<string>();
  const [cartSnapshot, setCartSnapshot] = useState<Cart | null>(null);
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
    () => {
      setCartSnapshot(cart.data ?? null);
      return checkoutCart({
        addressId: address?.id,
        revision: cart.data?.revision,
        deliveryOn: cart.data?.deliveryOn,
        addressSnapshot: address && buildAddressSnapshot(address),
        timeSlot: slot,
        paymentMethod: method,
      }).catch(async (error: unknown) => {
        if (error instanceof ApiError && error.status === 409)
          await Promise.all([cart.refetch(), addresses.refetch()]);
        throw error;
      });
    },
    () => void client.invalidateQueries({ queryKey: cartKey }),
  );
  // Giỏ còn đang lưu hoặc đang tải lại thì tổng tiền trên trang chưa chắc đúng.
  const cartBusy = useIsMutating({ mutationKey: cartSaveKey }) > 0 || cart.isFetching;

  if (write.data) return <Placed result={write.data} cartSnapshot={cartSnapshot} />;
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

  if (cart.data.needsReview)
    return (
      <Notice tone="warning" title="Giỏ hàng cần điều chỉnh">
        {cart.data.groups
          .filter((g) => g.canTransact)
          .flatMap((g) => g.items)
          .filter((i) => !i.available || i.quantity > i.maxQuantity)
          .map((i) => (
            <p key={i.variantId + (i.batchId ?? '')}>
              {i.productName} · {i.label}
              {i.batchCode ? ' · ' + i.batchCode : ''}.{' '}
              {i.availabilityReason ??
                `Bạn chọn ${i.quantity}, còn ${i.maxQuantity} ${unitName[i.unit]}.`}
            </p>
          ))}
        <ActionLink to="/gio-hang">Chỉnh giỏ hàng</ActionLink>
      </Notice>
    );
  const eligibleGroups = cart.data.groups.filter((group) => group.canTransact);
  const blockedGroups = cart.data.groups.filter((group) => !group.canTransact);
  const hasPayable = eligibleGroups.length > 0;

  const editing = editor === 'new' ? 'new' : list.find((a) => a.id === editor);
  const close = () => {
    if (editor) void navigate(-1);
  };

  const codInvalid =
    method === 'cod' &&
    (BigInt(cart.data.totalVnd) > COD_LIMIT_VND || eligibleGroups.some((g) => !g.codEnabled));
  const disabledReason = codInvalid
    ? 'Giỏ hàng đã thay đổi. Chọn phương thức thanh toán khác.'
    : !user.emailVerifiedAt
      ? 'Xác minh email trước khi đặt mua.'
      : !hasPayable
        ? 'Không có nhà vườn đủ điều kiện giao dịch trong giỏ hàng.'
        : !address
          ? 'Thêm địa chỉ giao hàng ở bước trên để đặt mua.'
          : '';
  const submitDisabled =
    codInvalid ||
    !user.emailVerifiedAt ||
    cartBusy ||
    !address ||
    !hasPayable ||
    addresses.isFetching;

  return (
    <>
      <Stepper
        steps={RETAIL_CHECKOUT_STEPS}
        current="checkout"
        label="Bốn bước đặt hoa bán lẻ"
        className={styles.stepper}
      />
      <Modal
        open={!!editing}
        size="wide"
        onClose={close}
        title={editing === 'new' ? 'Thêm địa chỉ giao hàng' : 'Sửa địa chỉ giao hàng'}
        footer={
          editing ? (
            <>
              <Button type="button" tone="quiet" onClick={close} disabled={addressSaving}>
                Hủy
              </Button>
              <Button type="submit" form={addressModalFormId} busy={addressSaving}>
                Lưu địa chỉ
              </Button>
            </>
          ) : undefined
        }
      >
        {editing && (
          <div className={styles.addressModal}>
            <AddressForm
              key={editing === 'new' ? 'new' : editing.id}
              formId={addressModalFormId}
              onBusy={setAddressSaving}
              item={editing === 'new' ? undefined : editing}
              deleting={false}
              onSaved={(saved) => {
                setChosen(saved.id);
                notify.success('Đã lưu địa chỉ giao hàng');
                close();
                void client.invalidateQueries({ queryKey: addressKey(user.id) });
              }}
            />
          </div>
        )}
      </Modal>
      {/* Biểu mẫu đặt mua tách riêng khỏi biểu mẫu thêm địa chỉ nội tuyến để tránh lồng <form>. */}
      <form
        id={checkoutFormId}
        method="post"
        onSubmit={(event) => {
          if (submitDisabled) {
            event.preventDefault();
            return;
          }
          write.submit(event, undefined);
        }}
      />
      {blockedGroups.length > 0 && (
        <Notice
          tone="warning"
          title={
            hasPayable
              ? 'Một số nhà vườn tạm chưa nhận đơn mua lẻ'
              : 'Các nhà vườn trong giỏ tạm chưa nhận đơn mua lẻ'
          }
          className={styles.blockedBanner}
        >
          {hasPayable ? (
            <>
              Sản phẩm của{' '}
              <strong>{blockedGroups.map((group) => group.farmName).join(', ')}</strong> sẽ được giữ
              lại trong giỏ hàng. Bạn vẫn có thể tiếp tục đặt mua các nhà vườn còn lại.
            </>
          ) : (
            <>
              <strong>{blockedGroups.map((group) => group.farmName).join(', ')}</strong> hiện chưa
              đủ điều kiện nhận đơn mua lẻ.{' '}
              <Link to="/gio-hang">Quay lại giỏ hàng để điều chỉnh</Link>.
            </>
          )}
        </Notice>
      )}
      <div className={styles.layout}>
        <div className={styles.steps}>
          {list.length === 0 ? (
            <section className={styles.step} aria-labelledby="inline-address-heading">
              <h2 id="inline-address-heading" className={styles.stepHeading}>
                Địa chỉ giao hàng
              </h2>
              <p className={styles.stepHint}>
                Bạn chưa có địa chỉ đã lưu. Nhập địa chỉ nhận hoa ngay tại đây để đặt mua.
              </p>
              <AddressForm
                forceDefault
                submitLabel="Lưu địa chỉ để tiếp tục"
                onSaved={(saved) => {
                  setChosen(saved.id);
                  notify.success('Đã lưu địa chỉ giao hàng');
                  void client.invalidateQueries({ queryKey: addressKey(user.id) });
                }}
              />
            </section>
          ) : (
            <Addresses
              list={list}
              address={address}
              select={setChosen}
              edit={openEditor}
              formId={checkoutFormId}
            />
          )}
          <fieldset className={styles.step}>
            <legend>Khung giờ giao</legend>
            <p className={styles.stepHint}>{cart.data.cutoffHint}</p>
            <div className={styles.slots}>
              {deliverySlots.map((time) => (
                <label key={time} className={styles.slot}>
                  <Radio
                    name="timeSlot"
                    form={checkoutFormId}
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
          <Methods
            groups={eligibleGroups}
            totalVnd={cart.data.totalVnd}
            method={method}
            setMethod={setMethod}
            sepayOn={sepayOn}
            formId={checkoutFormId}
          />
        </div>
        <Summary
          deliveryOn={cart.data.deliveryOn}
          groups={eligibleGroups}
          totalVnd={cart.data.totalVnd}
          method={method}
        >
          <div className={styles.recap} aria-live="polite">
            <FactList
              layout="rows"
              items={[
                {
                  label: 'Người nhận',
                  value: address?.recipientName,
                  hint: address?.recipientPhone,
                },
                {
                  label: 'Giao đến',
                  value: address?.address,
                  hint: address ? formatAddressRegion(address) : null,
                  wide: true,
                },
                { label: 'Ngày giao dự kiến', value: date(cart.data.deliveryOn) },
                { label: 'Khung giờ', value: slot },
                { label: 'Thanh toán', value: paymentMethods[method].label },
              ]}
            />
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
          <div className={styles.submitArea}>
            <Button
              type="submit"
              form={checkoutFormId}
              busy={write.isPending}
              disabled={submitDisabled}
            >
              Đặt mua · {vnd(cart.data.totalVnd)}
            </Button>
            {disabledReason && <p className={styles.disabledReason}>{disabledReason}</p>}
          </div>
          <ActionLink to="/gio-hang" tone="quiet">
            Quay lại giỏ hàng
          </ActionLink>
        </Summary>
      </div>
    </>
  );
}

function Addresses({
  list,
  address,
  select,
  edit,
  formId,
}: {
  list: SavedAddress[];
  address?: SavedAddress;
  select: (id: string) => void;
  edit: (item: SavedAddress | 'new') => void;
  formId: string;
}) {
  return (
    <fieldset className={styles.step}>
      <legend>Địa chỉ giao hàng</legend>
      <div className={styles.addressList}>
        {list.map((item) => (
          <div key={item.id} className={styles.addressItem}>
            <label className={styles.card}>
              <Radio
                name="addressId"
                form={formId}
                value={item.id}
                checked={item.id === address?.id}
                onChange={() => select(item.id)}
                required
              />
              <span>
                <strong>{item.label}</strong>
                <span>{item.recipientName}</span>
                <span className={styles.cardPhone}>{item.recipientPhone}</span>
                <span>{formatFullAddress(item)}</span>
                {hasCoordinates(item) && (
                  <span className={styles.cardCoords}>
                    <Icon name="mapPin" /> Đã ghim tọa độ ({item.lat.toFixed(5)},{' '}
                    {item.lng.toFixed(5)})
                  </span>
                )}
              </span>
            </label>
            {item.id === address?.id && (
              <Button
                type="button"
                tone="quiet"
                className={styles.addressEdit}
                aria-label="Sửa địa chỉ"
                onClick={() => edit(item)}
              >
                <Icon name="edit" />
                Sửa
              </Button>
            )}
          </div>
        ))}
      </div>
      <div className={styles.addressActions}>
        <Button type="button" tone="secondary" onClick={() => edit('new')}>
          <Icon name="plus" />
          Thêm địa chỉ giao hàng
        </Button>
      </div>
    </fieldset>
  );
}

function Methods({
  groups,
  totalVnd,
  method,
  setMethod,
  sepayOn,
  formId,
}: {
  groups: Cart['groups'];
  totalVnd: string;
  method: PaymentMethod;
  setMethod: (key: PaymentMethod) => void;
  sepayOn: boolean;
  formId: string;
}) {
  const overLimit = BigInt(totalVnd) > COD_LIMIT_VND;
  const refusing = groups.filter((group) => !group.codEnabled);
  const codBlocked = overLimit
    ? `Không dùng được: tổng đơn trên ${vnd(COD_LIMIT_VND.toString())}.`
    : refusing.length
      ? `Không dùng được: ${refusing.map((group) => group.farmName).join(', ')} chưa nhận COD.`
      : '';
  return (
    <fieldset className={styles.step}>
      <legend>Phương thức thanh toán</legend>
      <div className={styles.methods}>
        {(Object.keys(paymentMethods) as PaymentMethod[])
          .filter((key) => key !== 'sepay' || sepayOn)
          .map((key) => {
            const blocked = key === 'cod' && codBlocked;
            return (
              <label key={key} className={`${styles.card} ${styles.methodCard}`}>
                <Radio
                  name="paymentMethod"
                  form={formId}
                  value={key}
                  checked={method === key}
                  onChange={() => setMethod(key)}
                  disabled={Boolean(blocked)}
                  required
                />
                <span className={styles.methodIcon}>
                  <PaymentLogo method={key} size="md" />
                </span>
                <span className={styles.methodBody}>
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

function Summary({
  deliveryOn,
  groups,
  totalVnd,
  method,
  children,
}: {
  groups: Cart['groups'];
  totalVnd: string;
  method: PaymentMethod;
  deliveryOn: string;
  children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const summaryId = useId();
  const [beforeSummary, setBeforeSummary] = useState(false);
  const [expandedFarms, setExpandedFarms] = useState<Record<string, boolean>>({});
  const split = `${groups.length} đơn từ ${groups.length} vườn`;
  const multiFarm = groups.length > 1;
  const totalItems = groups.reduce((sum, group) => sum + group.items.length, 0);
  const flowersSubtotal = groups.reduce((sum, group) => sum + BigInt(group.subtotalVnd), 0n);
  const shippingTotal = groups.reduce((sum, group) => sum + BigInt(group.shippingFeeVnd), 0n);
  const adjustment = BigInt(totalVnd) - flowersSubtotal - shippingTotal;
  const isFarmExpanded = (artisanId: string) => expandedFarms[artisanId] ?? !multiFarm;
  const allExpanded = groups.length > 0 && groups.every((group) => isFarmExpanded(group.artisanId));
  const toggleAllFarms = () => {
    const nextState = !allExpanded;
    setExpandedFarms(Object.fromEntries(groups.map((group) => [group.artisanId, nextState])));
  };
  useEffect(() => {
    const target = heading.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setBeforeSummary(!entry.isIntersecting && entry.boundingClientRect.top > 0);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return (
    <aside className={styles.summary} aria-labelledby="order-summary">
      <h2 ref={heading} tabIndex={-1} id="order-summary">
        Đơn của bạn
      </h2>
      {groups.length > 0 && (
        <div className={styles.split}>
          <strong>{split}</strong>
          <span>
            {paymentMethods[method].label} · Dự kiến giao {date(deliveryOn)}
          </span>
        </div>
      )}
      {multiFarm && (
        <div className={styles.ledgerToolbar}>
          <span>
            {groups.length} vườn · {totalItems} món
          </span>
          <button
            type="button"
            className={styles.expandAllBtn}
            aria-expanded={allExpanded}
            onClick={toggleAllFarms}
          >
            {allExpanded ? 'Thu gọn chi tiết' : 'Xem chi tiết từng món'}
          </button>
        </div>
      )}
      <div
        className={styles.summaryItems}
        role="region"
        aria-label="Tiền hoa và phí giao từng vườn"
      >
        {groups.map((group) => {
          const farmTotal = (BigInt(group.subtotalVnd) + BigInt(group.shippingFeeVnd)).toString();
          const expanded = isFarmExpanded(group.artisanId);
          const detailId = `${summaryId}-farm-${group.artisanId}`;
          return (
            <section
              key={group.artisanId}
              className={styles.farmLedger}
              aria-label={group.farmName}
            >
              <button
                type="button"
                className={styles.farmToggle}
                aria-expanded={expanded}
                aria-controls={detailId}
                onClick={() =>
                  setExpandedFarms((prev) => ({
                    ...prev,
                    [group.artisanId]: !expanded,
                  }))
                }
              >
                <span className={styles.farmTitleGroup}>
                  <strong className={styles.farmName}>{group.farmName}</strong>
                  <span className={styles.farmSubline}>
                    {group.items.length} món · Hoa {vnd(group.subtotalVnd)} · Giao{' '}
                    {vnd(group.shippingFeeVnd)}
                  </span>
                </span>
                <span className={styles.farmRight}>
                  <strong className={styles.farmTotal}>{vnd(farmTotal)}</strong>
                  <span
                    className={styles.farmChevron}
                    data-open={expanded || undefined}
                    aria-hidden="true"
                  >
                    <Icon name="chevron" />
                  </span>
                </span>
              </button>
              {expanded && (
                <div id={detailId} className={styles.farmDetail}>
                  <dl>
                    {group.items.map((item) => (
                      <div key={item.variantId + (item.batchId ?? '')}>
                        <dt>
                          <span className={styles.lineName}>{item.productName}</span>
                          <span className={styles.lineMeta}>
                            {item.label && (
                              <span>
                                {item.label}
                                {bundleNote(item.unit, item.bundleSize)}
                              </span>
                            )}
                            {item.batchCode && <span>Lô {item.batchCode}</span>}
                            <span className={styles.lineQty}>
                              {item.quantity.toLocaleString('vi-VN')} {unitName[item.unit]}
                            </span>
                          </span>
                        </dt>
                        <dd>
                          {item.currentPrice &&
                            vnd((BigInt(item.currentPrice) * BigInt(item.quantity)).toString())}
                        </dd>
                      </div>
                    ))}
                    <div className={styles.farmFeeRow}>
                      <dt>Phí giao dự kiến</dt>
                      <dd>{vnd(group.shippingFeeVnd)}</dd>
                    </div>
                  </dl>
                </div>
              )}
            </section>
          );
        })}
      </div>
      <dl className={styles.totalsBreakdown}>
        <div>
          <dt>Tiền hoa ({totalItems} món)</dt>
          <dd>{vnd(flowersSubtotal.toString())}</dd>
        </div>
        <div>
          <dt>Phí giao dự kiến ({groups.length} vườn)</dt>
          <dd>{vnd(shippingTotal.toString())}</dd>
        </div>
        {adjustment !== 0n && (
          <div>
            <dt>Điều chỉnh</dt>
            <dd>{vnd(adjustment.toString())}</dd>
          </div>
        )}
      </dl>
      <p className={styles.total}>
        <span>Tổng thanh toán</span>
        <strong>{vnd(totalVnd)}</strong>
      </p>
      {children}
      {beforeSummary && groups.length > 0 && (
        <div className={styles.mobileBar}>
          <div className={styles.mobileBarTotal} aria-live="polite">
            <span>{split}</span>
            <strong>{vnd(totalVnd)}</strong>
          </div>
          <Button
            type="button"
            aria-controls="order-summary"
            onClick={() => {
              heading.current?.focus({ preventScroll: true });
              heading.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
            }}
          >
            Kiểm tra {groups.length} đơn
          </Button>
          <p>
            {paymentMethods[method].label} · Dự kiến giao {date(deliveryOn)}
          </p>
        </div>
      )}
    </aside>
  );
}

function Placed({ result, cartSnapshot }: { result: CheckoutResult; cartSnapshot: Cart | null }) {
  const [paid, setPaid] = useState(!result.payment);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  const firstOrderId = result.orders[0]?.id;
  const groupsByArtisan = new Map(
    (cartSnapshot?.groups ?? []).map((group) => [group.artisanId, group]),
  );

  const paidActions = (
    <>
      {firstOrderId && (
        <ActionLink to={result.orders.length === 1 ? `/don-mua/${firstOrderId}` : '/don-mua'}>
          {result.orders.length === 1 ? 'Xem đơn' : 'Xem các đơn mua'}
        </ActionLink>
      )}
      <ActionLink to="/hoa?kenh=retail" tone="secondary">
        Tiếp tục mua hoa
      </ActionLink>
    </>
  );

  return (
    <>
      <Stepper
        steps={RETAIL_CHECKOUT_STEPS}
        current={paid ? 'done' : 'payment'}
        finished={paid}
        label="Bốn bước đặt hoa bán lẻ"
        className={styles.stepper}
      />
      <section className={styles.placedWrap} aria-labelledby="placed">
        <header className={styles.placedHead}>
          <h2 id="placed">
            {paid
              ? `Đặt mua thành công · ${result.orders.length} đơn bán lẻ`
              : `Đã tạo ${result.orders.length} đơn bán lẻ · Chờ thanh toán`}
          </h2>
          {cartSnapshot?.deliveryOn && (
            <p className={styles.stepHint}>Dự kiến giao ngày {date(cartSnapshot.deliveryOn)}.</p>
          )}
          {!result.payment && (
            <p className={styles.stepHint}>
              Đơn thu hộ (COD) đã được gửi tới nhà vườn để chuẩn bị.
            </p>
          )}
        </header>

        {result.skippedFarms && result.skippedFarms.length > 0 && (
          <Notice tone="info">
            Sản phẩm của <strong>{result.skippedFarms.join(', ')}</strong> vẫn được giữ trong giỏ
            hàng vì nhà vườn tạm chưa nhận đơn mua lẻ.
          </Notice>
        )}

        {result.payment && (
          <PaymentBox
            payment={result.payment}
            onPaid={() => setPaid(true)}
            paidActions={paidActions}
          />
        )}

        <div className={styles.orderCards}>
          {result.orders.map((order) => {
            const snapGroup = order.artisanId ? groupsByArtisan.get(order.artisanId) : undefined;
            const farmName = order.farmName || snapGroup?.farmName || 'Nhà vườn Tây Tựu';
            const displayStatus =
              paid && order.status === 'pending_payment' ? 'confirmed' : order.status;
            return (
              <article key={order.id} className={styles.orderCard}>
                <header className={styles.orderCardHead}>
                  <div>
                    <h3>{farmName}</h3>
                    <span className={styles.orderCode}>{order.code}</span>
                  </div>
                  <StatusPill
                    status={displayStatus === 'confirmed' ? 'completed' : 'pending'}
                    label={retailStates[displayStatus] ?? displayStatus}
                  />
                </header>
                {snapGroup ? (
                  <ul className={styles.orderCardItems}>
                    {snapGroup.items.map((item) => (
                      <li key={item.variantId + (item.batchId ?? '')}>
                        <div className={styles.orderThumb}>
                          <Photo media={item.image} alt="" ratio="1/1" />
                        </div>
                        <div className={styles.orderItemInfo}>
                          <strong>{item.productName}</strong>
                          <span>
                            {item.label}
                            {bundleNote(item.unit, item.bundleSize)} ·{' '}
                            {item.quantity.toLocaleString('vi-VN')}{' '}
                            {unitName[item.unit] ?? item.unit}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : order.items && order.items.length > 0 ? (
                  <ul className={styles.orderCardItems}>
                    {order.items.map((item, idx) => (
                      <li key={idx}>
                        <div className={styles.orderItemInfo}>
                          <strong>{item.title}</strong>
                          <span>
                            {item.quantity.toLocaleString('vi-VN')}{' '}
                            {unitName[item.unit] ?? item.unit}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <footer className={styles.orderCardFoot}>
                  <div className={styles.orderTotal}>
                    <span>Tổng đơn</span>
                    <strong>{vnd(order.totalVnd)}</strong>
                  </div>
                  <ActionLink to={`/don-mua/${order.id}`} tone="secondary">
                    Xem đơn
                  </ActionLink>
                </footer>
              </article>
            );
          })}
        </div>

        <aside className={styles.nextSteps} aria-labelledby="next-steps-title">
          <h3 id="next-steps-title">Tiếp theo sẽ diễn ra gì?</h3>
          <ol>
            <li>
              {result.payment && !paid
                ? 'Hoàn tất chuyển khoản để đơn được chuyển ngay tới nhà vườn.'
                : 'Nhà vườn tiếp nhận đơn và chuẩn bị hoa tươi cắt mới theo khung giờ bạn chọn.'}
            </li>
            <li>Khi hoa bắt đầu giao, bạn nhận mã bàn giao 4 số trong trang chi tiết đơn.</li>
            <li>Kiểm tra hoa khi nhận và xác nhận hoàn tất trong vòng 24 giờ.</li>
          </ol>
          <div className={styles.placedActions}>
            <ActionLink to="/hoa?kenh=retail" tone="quiet">
              Tiếp tục mua hoa
            </ActionLink>
            <ActionLink to="/don-mua" tone="quiet">
              Quản lý đơn mua
            </ActionLink>
          </div>
        </aside>
      </section>
    </>
  );
}
