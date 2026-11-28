import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { unitName } from '../../lib/format';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../auth/api';
import type { ProductDetail } from '../catalog/api';
import { vnd } from '../payments/commercial';
import { Control, Feedback } from '../workspace/forms';
import { cartKey, saveCartItem } from './api';
import styles from './retail.module.css';

export function AddToCart({
  product,
  batchId,
  batchUnit,
}: {
  product: ProductDetail;
  batchId?: string;
  batchUnit?: string;
}) {
  const eligible = (product.variants ?? []).filter(
    (variant) =>
      variant.isActive &&
      (variant.retailPrice ?? product.retailPrice ?? 0) > 0 &&
      (!batchUnit || variant.unit === batchUnit),
  );
  if ((!product.retailEnabled && !product.isSampleBox) || !eligible.length) return null;
  return <CartForm product={product} variants={eligible} batchId={batchId} />;
}

function CartForm({
  product,
  variants,
  batchId,
}: {
  product: ProductDetail;
  variants: NonNullable<ProductDetail['variants']>;
  batchId?: string;
}) {
  const client = useQueryClient();
  const user = useSession().data?.user;
  const [variantId, select] = useState(variants[0]!.id);
  const variant = variants.find((item) => item.id === variantId) ?? variants[0]!;
  const write = useMutation({
    mutationFn: (quantity: number) =>
      saveCartItem({ variantId: variant.id, quantity, add: true, ...(batchId ? { batchId } : {}) }),
    onSuccess: (cart) => client.setQueryData([...cartKey, user?.id ?? 'guest'], cart),
  });
  if (user && user.role !== 'buyer') return null;
  return (
    <form
      className={styles.add}
      aria-label="Mua hoa"
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        write.mutate(Number(new FormData(event.currentTarget).get('quantity')));
      }}
    >
      <Control
        as="select"
        name="variantId"
        label="Phiên bản bán lẻ"
        value={variant.id}
        onChange={(event) => select(event.target.value)}
      >
        {variants.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label} · {vnd(String(item.retailPrice ?? product.retailPrice))}/
            {unitName[item.unit]}
          </option>
        ))}
      </Control>
      <Control
        type="number"
        name="quantity"
        label="Số lượng mua"
        min={1}
        max={variant.stockQty || 1}
        required
        defaultValue={1}
      />
      <Button type="submit" busy={write.isPending} disabled={variant.stockQty <= 0}>
        {variant.stockQty <= 0
          ? 'Đã hết hàng'
          : batchId
            ? 'Đặt mua từ lứa hoa này'
            : 'Thêm vào giỏ'}
      </Button>
      <Feedback error={write.error} />
      {write.isSuccess && (
        <p role="status">
          Đã thêm vào giỏ. <Link to="/gio-hang">Xem giỏ hàng</Link>
        </p>
      )}
    </form>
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
  return query.data ? <AddToCart product={query.data} batchId={batchId} batchUnit={unit} /> : null;
}
