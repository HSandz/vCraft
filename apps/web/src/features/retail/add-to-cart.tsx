import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { QuantityStepper } from '../../components/quantity-stepper';
import { Button } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { unitName } from '../../lib/format';
import { useSession } from '../auth/api';
import type { ProductDetail, ProductVariant } from '../catalog/api';
import { vnd } from '../payments/commercial';
import { Control, Feedback } from '../workspace/forms';
import { cartKey, saveCartItem } from './api';
import { OwnProductNote, useFarmRelation } from './own-farm';
import styles from './retail.module.css';

/** Giá bán lẻ của một quy cách; `null` khi quy cách đó không bán lẻ. */
export function retailPriceOf(product: ProductDetail, variant: ProductVariant): number | null {
  if (!product.retailEnabled && !(product.isSampleBox && variant.isSample)) return null;
  const price = variant.retailPrice ?? product.retailPrice ?? 0;
  return variant.isActive && price > 0 ? price : null;
}

function CartForm({ variant, batchId }: { variant: ProductVariant; batchId?: string }) {
  const client = useQueryClient();
  const user = useSession().data?.user;
  const id = useId();
  const [quantity, setQuantity] = useState<number | ''>(1);
  const write = useMutation({
    mutationFn: (amount: number) =>
      saveCartItem({
        variantId: variant.id,
        quantity: amount,
        add: true,
        ...(batchId ? { batchId } : {}),
      }),
    onSuccess: (cart) => client.setQueryData([...cartKey, user?.id ?? 'guest'], cart),
  });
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
      {write.isSuccess && (
        <p role="status">
          Đã thêm vào giỏ. <Link to="/gio-hang">Xem giỏ hàng</Link>
        </p>
      )}
    </form>
  );
}

/** Mua lẻ đúng quy cách đã chọn ở bộ chọn của trang. */
export function AddToCart({
  variant,
  artisanSlug,
}: {
  variant: ProductVariant;
  artisanSlug?: string;
}) {
  const relation = useFarmRelation(artisanSlug);
  if (relation === 'staff') return null;
  if (relation === 'own') return <OwnProductNote />;
  // Đổi quy cách thì số lượng và lời báo của quy cách trước không còn đúng.
  return <CartForm key={variant.id} variant={variant} />;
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
      <CartForm key={variant.id} variant={variant} batchId={batchId} />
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
    queryFn: ({ signal }) =>
      apiFetch<ProductDetail>('/api/products/' + encodeURIComponent(slug), { signal }),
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
