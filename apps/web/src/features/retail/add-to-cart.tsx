import { useId, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { QuantityStepper } from '../../components/quantity-stepper';
import { Button } from '../../components/ui';
import { bundleNote, unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import { useSession } from '../auth/api';
import type { ProductDetail, ProductVariant } from '../catalog/api';
import { vnd } from '../payments/commercial';
import { Control, Feedback } from '../workspace/forms';
import { cartKey, cartSaveKey, saveCartItem, useCart, type Cart } from './api';
import { OwnProductNote, useFarmRelation } from './own-farm';
import styles from './retail.module.css';

/** Giá bán lẻ của một quy cách; `null` khi quy cách đó không bán lẻ. */
export function retailPriceOf(product: ProductDetail, variant: ProductVariant): number | null {
  if (!product.retailEnabled && !(product.isSampleBox && variant.isSample)) return null;
  const price = variant.retailPrice ?? product.retailPrice ?? 0;
  return variant.isActive && price > 0 ? price : null;
}

/**
 * Toast “Đã thêm vào giỏ”: ảnh, tên, số lượng đang có trong giỏ và hai lối đi tiếp. Dùng chung `id`
 * nên bấm thêm nhiều lần chỉ cập nhật một toast.
 */
function announceAdded(
  cart: Cart,
  variantId: string,
  added: number,
  batchId: string | null,
  navigate: (to: string) => void,
) {
  const line = cart.groups
    .flatMap((group) => group.items)
    .find((item) => item.variantId === variantId && (item.batchId ?? null) === batchId);
  const unit = line ? (unitName[line.unit] ?? line.unit) : '';
  notify.success(line ? `Đã thêm ${line.productName} vào giỏ` : 'Đã thêm vào giỏ', {
    id: 'cart-added',
    description: line
      ? `+${added} ${unit} · trong giỏ: ${line.quantity} ${unit} · ${cart.count} sản phẩm`
      : `Giỏ hàng có ${cart.count} sản phẩm`,
    ...(line?.image && { image: line.image.thumb }),
    action: { label: 'Thanh toán', onClick: () => navigate('/thanh-toan') },
    cancel: { label: 'Xem giỏ', onClick: () => navigate('/gio-hang') },
  });
}

/** Làm rõ quy cách và số đang mua khi người đọc đã cuộn qua phần chọn. */
export function BuyBar({
  label,
  price,
  children,
}: {
  label: string;
  price: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.stickyBuyBar} role="region" aria-label="Mua nhanh">
      <div>
        <span>{label}</span>
        <strong>{price}</strong>
      </div>
      {children}
    </div>
  );
}

function CartForm({
  variant,
  batchId,
  batchAvailable,
  batchPrice,
  retailAvailable = true,
  stickyPrice,
}: {
  variant: ProductVariant;
  batchId?: string;
  batchPrice?: number;
  batchAvailable?: number;
  retailAvailable?: boolean;
  stickyPrice?: number;
}) {
  const client = useQueryClient();
  const user = useSession().data?.user;
  const id = useId();
  const navigate = useNavigate();
  const lines = useCart().data?.groups.flatMap((group) => group.items) ?? [];
  const inVariant = lines.reduce(
    (n, row) => n + (row.variantId === variant.id ? row.quantity : 0),
    0,
  );
  const inBatch = batchId
    ? lines.reduce((n, row) => n + (row.batchId === batchId ? row.quantity : 0), 0)
    : 0;
  const capacity = Math.max(
    0,
    Math.min(variant.stockQty - inVariant, (batchAvailable ?? Infinity) - inBatch, 1_000_000),
  );
  const [quantity, setQuantity] = useState<number | ''>(1);
  const write = useMutation({
    mutationKey: cartSaveKey,
    mutationFn: (amount: number) =>
      saveCartItem({
        variantId: variant.id,
        quantity: amount,
        add: true,
        ...(batchId ? { batchId } : {}),
      }),
    onError: (error) => {
      if (stickyPrice !== undefined) notify.failure(error);
      void client.invalidateQueries({ queryKey: cartKey });
      if (batchId) void client.invalidateQueries({ queryKey: ['trace'] });
    },
    onSuccess: (cart, amount) => {
      client.setQueryData([...cartKey, user?.id ?? 'guest'], cart);
      announceAdded(cart, variant.id, amount, batchId ?? null, navigate);
    },
  });
  if (!retailAvailable || variant.farmCanTransact === false) {
    return (
      <p className={styles.retailUnavailable} role="status">
        Nhà vườn tạm chưa nhận đơn mua lẻ.
      </p>
    );
  }
  const soldOut = capacity <= 0;
  const inCart = !!(inBatch || inVariant);
  const unit = unitName[variant.unit] ?? variant.unit;
  const valid =
    quantity !== '' && Number.isInteger(quantity) && quantity > 0 && quantity <= capacity;
  return (
    <form
      className={styles.add}
      aria-label="Mua hoa"
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && !write.isPending) write.mutate(quantity);
      }}
    >
      {batchPrice !== undefined && (
        <div className={styles.batchPrice} aria-live="polite">
          <span>
            {vnd(String(batchPrice))} / {unit} · {inCart ? 'Có thể thêm' : 'Còn'}{' '}
            {capacity.toLocaleString('vi-VN')} {unit}
          </span>
          {valid && <strong>Tiền hoa {vnd(String(BigInt(batchPrice) * BigInt(quantity)))}</strong>}
        </div>
      )}
      {variant.unit === 'bo' && variant.bundleSize && (
        <span className={styles.cartHint}>1 bó = {variant.bundleSize} cành</span>
      )}
      {inCart && (
        <span className={styles.cartHint}>
          Đã trừ số lượng đang có trong <Link to="/gio-hang">giỏ hàng</Link>.
          {batchId ? '' : ` Có thể thêm ${capacity.toLocaleString('vi-VN')} ${unit}.`}
        </span>
      )}
      <div className={styles.buyRow}>
        <div className={styles.quantity}>
          <label htmlFor={id}>Số lượng mua ({unit})</label>
          <QuantityStepper
            id={id}
            label={variant.label}
            value={quantity}
            onChange={setQuantity}
            max={Math.max(1, capacity)}
            invalid={!soldOut && !valid}
            disabled={soldOut || write.isPending}
          />
        </div>
        <Button type="submit" busy={write.isPending} disabled={soldOut || !valid}>
          {soldOut
            ? inCart
              ? 'Đã đủ trong giỏ'
              : 'Đã hết hàng'
            : batchId
              ? 'Đặt mua từ lứa hoa này'
              : 'Thêm vào giỏ'}
        </Button>
      </div>
      {!soldOut && !valid && (
        <span className={styles.cartHint} role="alert">
          Chọn từ 1 đến {capacity.toLocaleString('vi-VN')} {unit}
          {batchId ? ' của lô này' : ''}.
        </span>
      )}
      <Feedback error={write.error} />
      {stickyPrice !== undefined && (
        <BuyBar
          label={`${valid ? `${quantity} ${unit} · ` : ''}${variant.label}`}
          price={
            valid
              ? vnd((BigInt(stickyPrice) * BigInt(quantity)).toString())
              : `${vnd(String(stickyPrice))} / ${unit}`
          }
        >
          {soldOut || valid ? (
            <Button
              type="submit"
              disabled={soldOut}
              busy={write.isPending}
              aria-label={soldOut ? undefined : 'Mua nhanh: Thêm vào giỏ'}
            >
              {soldOut ? 'Đã hết hàng' : 'Thêm vào giỏ'}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => {
                const input = document.getElementById(id);
                input?.focus({ preventScroll: true });
                input?.scrollIntoView({ block: 'center', behavior: 'instant' });
              }}
            >
              Chỉnh số lượng
            </Button>
          )}
        </BuyBar>
      )}
    </form>
  );
}

/** Mua lẻ đúng quy cách đã chọn ở bộ chọn của trang. */
export function AddToCart({
  variant,
  artisanSlug,
  retailAvailable,
  stickyPrice,
}: {
  variant: ProductVariant;
  artisanSlug?: string;
  retailAvailable?: boolean;
  stickyPrice?: number;
}) {
  const relation = useFarmRelation(artisanSlug);
  if (relation === 'staff') return null;
  if (relation === 'own') return <OwnProductNote />;
  // Đổi quy cách thì số lượng và lời báo của quy cách trước không còn đúng.
  return (
    <CartForm
      key={variant.id}
      variant={variant}
      retailAvailable={retailAvailable}
      stickyPrice={stickyPrice}
    />
  );
}

/** Giá, đơn vị và tồn lô dùng cùng phiên bản đang chọn với phần đầu trang QR. */
export function BuyFromBatch({
  product,
  batchId,
  batchAvailable,
  variants,
  variant,
  onSelect,
}: {
  product: ProductDetail;
  batchId: string;
  batchAvailable: number;
  variants: ProductVariant[];
  variant: ProductVariant;
  onSelect: (id: string) => void;
}) {
  const relation = useFarmRelation(product.artisan.slug);
  if (relation === 'staff') return null;
  if (relation === 'own') return <OwnProductNote />;
  return (
    <>
      <Control
        as="select"
        name="variantId"
        label="Phiên bản bán lẻ"
        value={variant.id}
        onChange={(event) => onSelect(event.target.value)}
      >
        {variants.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
            {bundleNote(item.unit, item.bundleSize)} · {vnd(String(retailPriceOf(product, item)))}/
            {unitName[item.unit]}
            {item.stockQty <= 0 ? ' · Hết hàng' : ''}
          </option>
        ))}
      </Control>
      <CartForm
        key={variant.id}
        variant={variant}
        batchId={batchId}
        batchAvailable={batchAvailable}
        batchPrice={retailPriceOf(product, variant) ?? undefined}
        retailAvailable={product.retailAvailable ?? product.canTransact}
      />
    </>
  );
}
