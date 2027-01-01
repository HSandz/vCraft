import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState } from '../../components/empty-state';
import { Icon } from '../../components/icons';
import { QuantityStepper } from '../../components/quantity-stepper';
import { Stepper } from '../../components/stepper';
import { ActionLink, Button, ErrorState, Loading, Photo, StatusPill } from '../../components/ui';
import { bundleNote, unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import { useSession } from '../auth/api';
import { vnd } from '../payments/commercial';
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
const REMOVE_ANIM_MS = 180;

export function CartPage() {
  const user = useSession().data?.user;
  const canBuy = !user || user.role === 'member';
  const query = useCart();
  return (
    <div className={styles.page}>
      <title>Giỏ hàng · vBloom</title>
      <h1>Giỏ hàng</h1>
      <Stepper
        steps={RETAIL_CHECKOUT_STEPS}
        current="cart"
        label="Bốn bước đặt hoa bán lẻ"
        className={styles.stepper}
      />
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
        <CartContent cart={query.data} signedIn={Boolean(user)} />
      )}
    </div>
  );
}

type EditState = 'invalid' | 'saving' | null;
const itemKey = (item: CartItem) => item.variantId + (item.batchId ?? '');

function CartContent({ cart, signedIn }: { cart: Cart; signedIn: boolean }) {
  const client = useQueryClient();
  const user = useSession().data?.user;
  const [edits, setEdits] = useState<Record<string, EditState>>({});
  const validLines = cart.groups.filter((g) => g.canTransact).flatMap((g) => g.items);
  const saving =
    useIsMutating({ mutationKey: cartSaveKey }) > 0 ||
    validLines.some((i) => edits[itemKey(i)] === 'saving');
  const needsReview = cart.needsReview || validLines.some((i) => edits[itemKey(i)] === 'invalid');
  const eligibleGroups = cart.groups.filter((group) => group.canTransact);
  const blockedGroups = cart.groups.filter((group) => !group.canTransact);

  const removeGroup = useMutation({
    mutationKey: cartSaveKey,
    scope: { id: 'cart-save' },
    mutationFn: async (group: Cart['groups'][number]) => {
      let latest = cart;
      for (const item of group.items) {
        latest = await saveCartItem({
          variantId: item.variantId,
          quantity: 0,
          ...(item.batchId ? { batchId: item.batchId } : {}),
        });
      }
      return { latest, farmName: group.farmName };
    },
    onSuccess: ({ latest, farmName }) => {
      client.setQueryData([...cartKey, user?.id ?? 'guest'], latest);
      notify.info(`Đã bỏ sản phẩm của ${farmName} khỏi giỏ`, { id: 'cart-group-removed' });
    },
    onError: (error) => {
      notify.failure(error);
    },
  });

  const flowerSubtotal = eligibleGroups
    .reduce((sum, group) => sum + BigInt(group.subtotalVnd), 0n)
    .toString();
  const shippingSubtotal = eligibleGroups
    .reduce((sum, group) => sum + BigInt(group.shippingFeeVnd), 0n)
    .toString();
  const hasPayable = eligibleGroups.length > 0;

  return (
    <div className={styles.layout}>
      <div className={styles.groups}>
        {cart.groups.map((group) => (
          <section
            className={`${styles.group} ${!group.canTransact ? styles.groupBlocked : ''}`.trim()}
            key={group.artisanId}
            aria-labelledby={'farm-' + group.artisanId}
          >
            <header className={styles.groupHeader}>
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
                {!group.canTransact && (
                  <StatusPill status="pending" label="Tạm chưa nhận đơn mua lẻ" />
                )}
              </div>
              {group.canTransact ? (
                <p>{group.cutoffHint}</p>
              ) : (
                <div className={styles.blockedNotice} role="alert">
                  <p>
                    {group.unavailableReason ?? 'Nhà vườn tạm chưa đủ điều kiện nhận đơn mua lẻ.'}{' '}
                    Các sản phẩm này không được tính vào tổng thanh toán.
                  </p>
                  <Button
                    type="button"
                    tone="dangerQuiet"
                    busy={
                      removeGroup.isPending && removeGroup.variables?.artisanId === group.artisanId
                    }
                    onClick={() => removeGroup.mutate(group)}
                  >
                    Bỏ sản phẩm của nhà vườn này
                  </Button>
                </div>
              )}
            </header>
            <ul className={styles.lines}>
              {group.items.map((item) => (
                <CartLine
                  key={item.variantId + (item.batchId ?? '')}
                  item={item}
                  updateEdit={(state) =>
                    setEdits((previous) => ({ ...previous, [itemKey(item)]: state }))
                  }
                  farmCanTransact={group.canTransact}
                />
              ))}
            </ul>
            {group.canTransact && !needsReview && (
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
            )}
          </section>
        ))}
      </div>
      {!signedIn && hasPayable && (
        <p className={`${styles.hint} ${styles.signInHintMobile}`}>
          Bạn đăng nhập trước khi đặt mua; giỏ hàng được giữ lại.
        </p>
      )}
      <aside className={styles.summary} aria-labelledby="cart-summary">
        <h2 id="cart-summary">Tóm tắt giỏ hàng</h2>
        {needsReview ? (
          <p role="alert" className={styles.overStock}>
            Chỉnh số lượng hoặc bỏ dòng chưa thể mua trước khi thanh toán.
          </p>
        ) : (
          <>
            <dl className={styles.breakdown}>
              <div>
                <dt>Tiền hoa</dt>
                <dd>{vnd(flowerSubtotal)}</dd>
              </div>
              {hasPayable && (
                <div>
                  <dt>Phí giao ({eligibleGroups.length} nhà vườn)</dt>
                  <dd>{vnd(shippingSubtotal)}</dd>
                </div>
              )}
            </dl>
            <p className={styles.total}>
              <span>Tổng dự kiến</span>
              <strong>{vnd(cart.totalVnd)}</strong>
            </p>
          </>
        )}
        {blockedGroups.length > 0 && hasPayable && (
          <p className={styles.hint}>
            Đã loại trừ {blockedGroups.length} nhà vườn tạm chưa nhận đơn mua lẻ khỏi tổng này.
          </p>
        )}
        <p className={styles.saving} role="status">
          {saving ? 'Đang cập nhật giỏ…' : ''}
        </p>
        {hasPayable && (needsReview || saving) ? (
          <Button type="button" disabled>
            Tiếp tục thanh toán
          </Button>
        ) : hasPayable ? (
          <ActionLink to={signedIn ? '/thanh-toan' : '/dang-nhap?tiep-tuc=%2Fthanh-toan'}>
            Tiếp tục thanh toán
          </ActionLink>
        ) : (
          <>
            <Button type="button" disabled>
              Tiếp tục thanh toán
            </Button>
            <p className={styles.hint}>
              Giỏ hàng chưa có nhà vườn đủ điều kiện giao dịch. Hãy bỏ các mục tạm ngừng ở trên.
            </p>
          </>
        )}
        {!signedIn && hasPayable && (
          <p className={`${styles.hint} ${styles.signInHint}`}>
            Bạn đăng nhập trước khi đặt mua; giỏ hàng được giữ lại.
          </p>
        )}
        <ActionLink to="/hoa?kenh=retail" tone="quiet" className={styles.more}>
          Mua thêm hoa
        </ActionLink>
      </aside>
    </div>
  );
}

function CartLine({
  item,
  updateEdit,
  farmCanTransact,
}: {
  item: CartItem;
  updateEdit: (state: EditState) => void;
  farmCanTransact: boolean;
}) {
  const client = useQueryClient();
  const user = useSession().data?.user;
  const [edited, setEdited] = useState<number | '' | null>(null);
  const [removing, setRemoving] = useState(false);
  const draft = edited ?? item.quantity;
  const revision = useRef(0);

  const undoRemove = async (snapshot: CartItem) => {
    try {
      const restored = await saveCartItem({
        variantId: snapshot.variantId,
        quantity: snapshot.quantity,
        add: true,
        ...(snapshot.batchId ? { batchId: snapshot.batchId } : {}),
      });
      client.setQueryData([...cartKey, user?.id ?? 'guest'], restored);
      notify.success(`Đã thêm lại ${snapshot.productName} vào giỏ`, { id: 'cart-removed' });
    } catch (error) {
      notify.failure(error);
    }
  };

  const save = useMutation({
    mutationKey: cartSaveKey,
    // Cùng `scope` thì các lần ghi chạy lần lượt, giá trị gửi sau không thể bị giá trị cũ ghi đè.
    scope: { id: 'cart-save' },
    mutationFn: ({ quantity }: { quantity: number; revision: number; snapshot?: CartItem }) =>
      saveCartItem({
        variantId: item.variantId,
        quantity,
        ...(item.batchId ? { batchId: item.batchId } : {}),
      }),
    onSuccess: async (updated, { quantity, snapshot }) => {
      client.setQueryData([...cartKey, user?.id ?? 'guest'], updated);
      if (quantity === 0 && snapshot) {
        notify.info(`Đã bỏ ${snapshot.productName} khỏi giỏ`, {
          id: 'cart-removed',
          action: {
            label: 'Hoàn tác',
            onClick: () => void undoRemove(snapshot),
          },
        });
      }
      await client.invalidateQueries({ queryKey: cartKey });
    },
    onError: (error) => {
      setRemoving(false);
      void client.invalidateQueries({ queryKey: cartKey });
      notify.failure(error);
    },
    onSettled: (_, error, submitted) => {
      if (submitted.revision === revision.current) {
        const failed = !!error && submitted.quantity > 0;
        if (!failed) setEdited(null);
        updateEdit(failed ? 'invalid' : null);
      }
    },
  });

  const timer = useRef(0);
  const removeTimer = useRef(0);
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
  useEffect(
    () => () => {
      window.clearTimeout(removeTimer.current);
      latestFlush.current();
    },
    [],
  );

  const capacity = item.maxQuantity;
  const overStock =
    farmCanTransact && item.available && typeof draft === 'number' && draft > capacity;

  const change = (value: number | '') => {
    revision.current += 1;
    setEdited(value);
    window.clearTimeout(timer.current);
    const valid = value !== '' && Number.isInteger(value) && value >= 1 && value <= capacity;
    updateEdit(valid ? 'saving' : 'invalid');
    waiting.current = valid ? value : null;
    if (waiting.current !== null)
      timer.current = window.setTimeout(() => latestFlush.current(), SAVE_DELAY);
  };

  const remove = () => {
    window.clearTimeout(timer.current);
    waiting.current = null;
    revision.current += 1;
    updateEdit('saving');
    const snapshot = { ...item };
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      save.mutate({ quantity: 0, revision: revision.current, snapshot });
      return;
    }
    setRemoving(true);
    removeTimer.current = window.setTimeout(() => {
      save.mutate({ quantity: 0, revision: revision.current, snapshot });
    }, REMOVE_ANIM_MS);
  };

  const name =
    `${item.productName} · ${item.label}` + (item.batchCode ? ' · Lô ' + item.batchCode : '');
  const stockId = 'stock-' + item.variantId + (item.batchId ?? '');
  return (
    <li className={`${styles.line} ${removing ? styles.lineRemoving : ''}`.trim()}>
      <div className={styles.thumb}>
        <Photo media={item.image} alt="" ratio="1/1" />
      </div>
      <div className={styles.info}>
        <Link to={'/hoa/' + item.productSlug}>{item.productName}</Link>
        <p>
          {item.label}
          {bundleNote(item.unit, item.bundleSize)}
          {item.batchCode ? (
            <>
              {' · '}
              <Link to={'/lo/' + item.batchCode}>Lô {item.batchCode}</Link>
            </>
          ) : (
            ' · Vườn chọn lứa phù hợp'
          )}
          {item.isSampleBox && ' · Hộp mẫu'}
        </p>
        {item.currentPrice && (
          <p>
            {vnd(item.currentPrice)}/{unitName[item.unit]}
          </p>
        )}
        {!farmCanTransact ? null : !item.available ? (
          <p className={styles.overStock}>{item.availabilityReason ?? 'Tạm ngừng bán'}</p>
        ) : (
          <p id={stockId} className={overStock ? styles.overStock : undefined} aria-live="polite">
            {overStock ? `Bạn chọn ${draft}, chỉ còn ` : 'Còn '}
            {capacity.toLocaleString('vi-VN')} {unitName[item.unit]}
            {overStock &&
              (capacity > 0
                ? ', hãy giảm số lượng.'
                : '. Hãy bỏ dòng này hoặc giảm số lượng ở dòng cùng lô.')}
          </p>
        )}
      </div>
      <div className={styles.quantity}>
        <QuantityStepper
          name={'quantity-' + item.variantId + (item.batchId ?? '')}
          label={name}
          value={draft}
          onChange={change}
          max={Math.max(1, capacity)}
          disabled={
            !farmCanTransact ||
            !item.available ||
            removing ||
            (save.isPending && save.variables?.quantity === 0)
          }
          invalid={overStock}
          describedBy={farmCanTransact && item.available ? stockId : undefined}
        />
        {save.isError && edited !== null && (
          <button
            type="button"
            onClick={() => {
              setEdited(null);
              updateEdit(null);
              save.reset();
            }}
          >
            Dùng lại số đã lưu ({item.quantity})
          </button>
        )}
        <div className={styles.lineEnd}>
          {item.currentPrice && (
            <strong>{vnd((BigInt(item.currentPrice) * BigInt(item.quantity)).toString())}</strong>
          )}
          <button
            type="button"
            className={styles.removeBtn}
            aria-label={`Bỏ ${name} khỏi giỏ`}
            title="Bỏ khỏi giỏ"
            disabled={removing || (save.isPending && save.variables?.quantity === 0)}
            onClick={remove}
          >
            <Icon name="trash" />
          </button>
        </div>
      </div>
    </li>
  );
}
