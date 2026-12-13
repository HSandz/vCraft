import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState } from '../../components/empty-state';
import { QuantityStepper } from '../../components/quantity-stepper';
import { Stepper } from '../../components/stepper';
import { ActionLink, Button, ErrorState, Loading, Photo, StatusPill } from '../../components/ui';
import { unitName } from '../../lib/format';
import { useSession } from '../auth/api';
import { vnd } from '../payments/commercial';
import { Feedback } from '../workspace/forms';
import {
  RETAIL_CHECKOUT_STEPS,
  cartKey,
  cartSaveKey,
  saveCartItem,
  useCart,
  type Cart,
  type CartItem,
} from './api';
import styles from './cart.module.css';

const SAVE_DELAY = 500;

export function CartPage() {
  const user = useSession().data?.user;
  const canBuy = !user || user.role === 'member';
  const query = useCart();
  const [removed, setRemoved] = useState('');
  const notice = useRef<HTMLParagraphElement>(null);
  return (
    <div className={styles.page}>
      <title>Giỏ hàng · vBloom</title>
      <h1>Giỏ hàng</h1>
      <Stepper
        steps={RETAIL_CHECKOUT_STEPS}
        current="cart"
        label="Ba bước đặt hoa bán lẻ"
        className={styles.stepper}
      />
      {/* Dòng bị bỏ biến mất cùng nút vừa bấm, nên tiêu điểm chuyển về lời xác nhận này. */}
      <p ref={notice} className={styles.removed} role="status" tabIndex={-1}>
        {removed && `Đã bỏ ${removed} khỏi giỏ.`}
      </p>
      {!canBuy ? (
        <EmptyState title="Giỏ hàng dành cho khách mua" icon="shoppingBag">
          Dùng tài khoản khách mua để đặt hoa.
        </EmptyState>
      ) : query.isPending ? (
        <Loading label="Đang tải giỏ hàng…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : !query.data.groups.length ? (
        <EmptyState
          title="Giỏ hàng đang trống"
          icon="shoppingBag"
          action={<ActionLink to="/hoa?kenh=retail">Xem hoa đang bán lẻ</ActionLink>}
        >
          Chọn hoa có bán lẻ rồi bấm “Thêm vào giỏ”.
        </EmptyState>
      ) : (
        <CartContent
          cart={query.data}
          signedIn={Boolean(user)}
          onRemoved={(name) => {
            setRemoved(name);
            notice.current?.focus();
          }}
        />
      )}
    </div>
  );
}

function CartContent({
  cart,
  signedIn,
  onRemoved,
}: {
  cart: Cart;
  signedIn: boolean;
  onRemoved: (name: string) => void;
}) {
  const saving = useIsMutating({ mutationKey: cartSaveKey }) > 0;
  return (
    <div className={styles.layout}>
      <div className={styles.groups}>
        {cart.groups.map((group) => (
          <section
            className={styles.group}
            key={group.artisanId}
            aria-labelledby={'farm-' + group.artisanId}
          >
            <header>
              <div className={styles.farmTitle}>
                {group.farmAvatar && (
                  <img
                    src={group.farmAvatar.thumb || group.farmAvatar.medium}
                    alt=""
                    className={styles.farmAvatar}
                    loading="lazy"
                  />
                )}
                <h2 id={'farm-' + group.artisanId}>
                  <Link to={'/nha-vuon/' + group.farmSlug}>{group.farmName}</Link>
                </h2>
              </div>
              <p>{group.cutoffHint}</p>
            </header>
            <ul className={styles.lines}>
              {group.items.map((item) => (
                <CartLine
                  key={item.variantId + item.batchId}
                  item={item}
                  siblings={group.items}
                  onRemoved={onRemoved}
                />
              ))}
            </ul>
            <dl className={styles.subtotal}>
              <div>
                <dt>Tiền hoa</dt>
                <dd>{vnd(group.subtotalVnd)}</dd>
              </div>
              <div>
                <dt>Phí giao dự kiến</dt>
                <dd>{vnd(group.shippingFeeVnd)}</dd>
              </div>
            </dl>
          </section>
        ))}
      </div>
      <aside className={styles.summary} aria-labelledby="cart-summary">
        <h2 id="cart-summary">Tóm tắt giỏ hàng</h2>
        <dl className={styles.breakdown}>
          <div>
            <dt>Tiền hoa</dt>
            <dd>
              {vnd(
                cart.groups.reduce((sum, group) => sum + BigInt(group.subtotalVnd), 0n).toString(),
              )}
            </dd>
          </div>
          {cart.groups.map((group) => (
            <div key={group.artisanId}>
              <dt>Giao từ {group.farmName}</dt>
              <dd>{vnd(group.shippingFeeVnd)}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.total}>
          <span>Tổng dự kiến</span>
          <strong>{vnd(cart.totalVnd)}</strong>
        </p>
        <p className={styles.saving} role="status">
          {saving ? 'Đang cập nhật giỏ…' : ''}
        </p>
        <ActionLink to={signedIn ? '/thanh-toan' : '/dang-nhap?tiep-tuc=%2Fthanh-toan'}>
          Tiếp tục thanh toán
        </ActionLink>
        {!signedIn && (
          <p className={styles.hint}>Bạn đăng nhập trước khi đặt mua; giỏ hàng được giữ lại.</p>
        )}
        <Link to="/hoa?kenh=retail" className={styles.more}>
          Mua thêm hoa
        </Link>
      </aside>
    </div>
  );
}

function CartLine({
  item,
  siblings,
  onRemoved,
}: {
  item: CartItem;
  siblings: CartItem[];
  onRemoved: (name: string) => void;
}) {
  const client = useQueryClient();
  const [edited, setEdited] = useState<number | '' | null>(null);
  const draft = edited ?? item.quantity;
  const revision = useRef(0);
  const save = useMutation({
    mutationKey: cartSaveKey,
    // Cùng `scope` thì các lần ghi chạy lần lượt, giá trị gửi sau không thể bị giá trị cũ ghi đè.
    scope: { id: 'cart-save' },
    mutationFn: ({ quantity }: { quantity: number; revision: number }) =>
      saveCartItem({
        variantId: item.variantId,
        quantity,
        ...(item.batchId ? { batchId: item.batchId } : {}),
      }),
    onSuccess: async (_, { quantity }) => {
      if (quantity === 0) onRemoved(item.productName);
      await client.invalidateQueries({ queryKey: cartKey });
    },
    onSettled: (_, __, submitted) => {
      if (submitted.revision === revision.current) setEdited(null);
    },
  });
  const timer = useRef(0);
  const waiting = useRef<number | null>(null);
  const flush = () => {
    window.clearTimeout(timer.current);
    if (waiting.current !== null) {
      save.mutate({ quantity: waiting.current, revision: revision.current });
    }
    waiting.current = null;
  };
  const latestFlush = useRef(flush);
  useEffect(() => {
    latestFlush.current = flush;
  });
  // Rời trang khi còn thay đổi chờ lưu thì lưu ngay.
  useEffect(() => () => latestFlush.current(), []);

  const others = siblings.filter((row) => row !== item);
  const availableStock =
    item.stockQty -
    others.reduce((n, r) => n + (r.variantId === item.variantId ? r.quantity : 0), 0);
  const availableLot =
    item.batchAvailable === null
      ? Infinity
      : item.batchAvailable -
        others.reduce((n, r) => n + (r.batchId === item.batchId ? r.quantity : 0), 0);
  const capacity = Math.max(0, Math.min(availableStock, availableLot));
  const overStock = item.available && typeof draft === 'number' && draft > capacity;
  const change = (value: number | '') => {
    revision.current += 1;
    setEdited(value);
    window.clearTimeout(timer.current);
    const valid = value !== '' && Number.isInteger(value) && value >= 1 && value <= capacity;
    waiting.current = valid ? value : null;
    if (waiting.current !== null)
      timer.current = window.setTimeout(() => latestFlush.current(), SAVE_DELAY);
  };
  const remove = () => {
    window.clearTimeout(timer.current);
    waiting.current = null;
    revision.current += 1;
    save.mutate({ quantity: 0, revision: revision.current });
  };
  const name =
    `${item.productName} · ${item.label}` + (item.batchCode ? ' · Lô ' + item.batchCode : '');
  const stockId = 'stock-' + item.variantId + item.batchId;
  return (
    <li className={styles.line}>
      <div className={styles.thumb}>
        <Photo media={item.image} alt="" ratio="1/1" />
      </div>
      <div className={styles.info}>
        <Link to={'/hoa/' + item.productSlug}>{item.productName}</Link>
        <p>
          {item.label}
          {item.batchCode && ' · Lô ' + item.batchCode}
          {item.isSampleBox && ' · Hộp mẫu'}
        </p>
        {item.currentPrice && (
          <p>
            {vnd(item.currentPrice)}/{unitName[item.unit]}
          </p>
        )}
        {!item.available ? (
          <StatusPill status="removed" label="Tạm ngừng bán" />
        ) : (
          <p id={stockId} className={overStock ? styles.overStock : undefined} aria-live="polite">
            {overStock ? 'Chỉ còn ' : 'Còn '}
            {capacity.toLocaleString('vi-VN')} {unitName[item.unit]}
            {overStock && ', hãy giảm số lượng.'}
          </p>
        )}
      </div>
      <div className={styles.quantity}>
        <QuantityStepper
          name={'quantity-' + item.variantId + item.batchId}
          label={name}
          value={draft}
          onChange={change}
          max={Math.max(1, capacity)}
          disabled={!item.available || (save.isPending && save.variables.quantity === 0)}
          invalid={overStock}
          describedBy={item.available ? stockId : undefined}
        />
        {item.currentPrice && (
          <strong>{vnd((BigInt(item.currentPrice) * BigInt(item.quantity)).toString())}</strong>
        )}
        <Button
          type="button"
          tone="quiet"
          aria-label={`Bỏ ${name} khỏi giỏ`}
          busy={save.isPending && save.variables.quantity === 0}
          onClick={remove}
        >
          Bỏ khỏi giỏ
        </Button>
      </div>
      <div className={styles.error}>
        <Feedback error={save.error} />
      </div>
    </li>
  );
}
