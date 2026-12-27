import { useId, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { QuantityStepper } from '../../components/quantity-stepper';
import { Button } from '../../components/ui';
import { unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import { useSession } from '../auth/api';
import { getProduct, type ProductDetail, type ProductVariant } from '../catalog/api';
import { vnd } from '../payments/commercial';
import { Control, Feedback } from '../workspace/forms';
import { cartKey, cartSaveKey, saveCartItem, type Cart } from './api';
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
  retailAvailable = true,
  stickyPrice,
}: {
  variant: ProductVariant;
  batchId?: string;
  retailAvailable?: boolean;
  stickyPrice?: number;
}) {
  const client = useQueryClient();
  const user = useSession().data?.user;
  const id = useId();
  const navigate = useNavigate();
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
  const soldOut = variant.stockQty <= 0;
  const unit = unitName[variant.unit] ?? variant.unit;
  const valid =
    quantity !== '' && Number.isInteger(quantity) && quantity > 0 && quantity <= variant.stockQty;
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
      <div className={styles.buyRow}>
        <div className={styles.quantity}>
          <label htmlFor={id}>Số lượng mua ({unit})</label>
          <QuantityStepper
            id={id}
            label={variant.label}
            value={quantity}
            onChange={setQuantity}
            max={Math.max(1, variant.stockQty)}
            disabled={soldOut || write.isPending}
          />
        </div>
        <Button type="submit" busy={write.isPending} disabled={soldOut}>
          {soldOut ? 'Đã hết hàng' : batchId ? 'Đặt mua từ lứa hoa này' : 'Thêm vào giỏ'}
        </Button>
      </div>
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

/** Trang truy xuất không có bộ chọn quy cách nên form tự chọn trong các quy cách cùng đơn vị với lô. */
function BatchCart({
  product,
  batchId,
  variants,
}: {
  product: ProductDetail;
  batchId: string;
  variants: ProductVariant[];
}) {
  const [variantId, select] = useState(variants[0]!.id);
  const variant = variants.find((item) => item.id === variantId) ?? variants[0]!;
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
        onChange={(event) => select(event.target.value)}
      >
        {variants.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label} · {vnd(String(retailPriceOf(product, item)))}/{unitName[item.unit]}
          </option>
        ))}
      </Control>
      <CartForm
        key={variant.id}
        variant={variant}
        batchId={batchId}
        retailAvailable={product.retailAvailable ?? product.canTransact}
      />
    </>
  );
}

export function BuyFromBatch({
  slug,
  batchId,
  unit,
}: {
  slug: string;
  batchId: string;
  unit: string;
}) {
  const query = useQuery({
    queryKey: ['retail-batch-product', slug],
    queryFn: ({ signal }) => getProduct(slug, signal),
  });
  if (!query.data) return null;
  const product = query.data;
  const variants = (product.variants ?? []).filter(
    (variant) => variant.unit === unit && retailPriceOf(product, variant) !== null,
  );
  return variants.length ? (
    <BatchCart product={product} batchId={batchId} variants={variants} />
  ) : null;
}
