import { useId, useState } from 'react';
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
import { cartKey, saveCartItem, type Cart } from './api';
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

function CartForm({
  variant,
  batchId,
  retailAvailable = true,
}: {
  variant: ProductVariant & { farmCanTransact?: boolean };
  batchId?: string;
  retailAvailable?: boolean;
}) {
  const client = useQueryClient();
  const user = useSession().data?.user;
  const id = useId();
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState<number | ''>(1);
  const write = useMutation({
    mutationFn: (amount: number) =>
      saveCartItem({
        variantId: variant.id,
        quantity: amount,
        add: true,
        ...(batchId ? { batchId } : {}),
      }),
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
  return (
    <form
      className={styles.add}
      aria-label="Mua hoa"
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        write.mutate(Number(quantity));
      }}
    >
      <div className={styles.buyRow}>
        <div className={styles.quantity}>
          <label htmlFor={id}>Số lượng mua ({unitName[variant.unit] ?? variant.unit})</label>
          <QuantityStepper
            id={id}
            label={variant.label}
            value={quantity}
            onChange={setQuantity}
            max={Math.max(1, variant.stockQty)}
            disabled={soldOut}
          />
        </div>
        <Button type="submit" busy={write.isPending} disabled={soldOut}>
          {soldOut ? 'Đã hết hàng' : batchId ? 'Đặt mua từ lứa hoa này' : 'Thêm vào giỏ'}
        </Button>
      </div>
      <Feedback error={write.error} />
    </form>
  );
}

/** Mua lẻ đúng quy cách đã chọn ở bộ chọn của trang. */
export function AddToCart({
  variant,
  artisanSlug,
  retailAvailable,
}: {
  variant: ProductVariant & { farmCanTransact?: boolean };
  artisanSlug?: string;
  retailAvailable?: boolean;
}) {
  const relation = useFarmRelation(artisanSlug);
  if (relation === 'staff') return null;
  if (relation === 'own') return <OwnProductNote />;
  // Đổi quy cách thì số lượng và lời báo của quy cách trước không còn đúng.
  return (
    <CartForm
      key={variant.id}
      variant={variant}
      retailAvailable={retailAvailable ?? variant.farmCanTransact !== false}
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
        retailAvailable={
          (product as ProductDetail & { canTransact?: boolean }).canTransact !== false
        }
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
