import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { ActionLink, Button, Notice } from '../../components/ui';
import { dateTime, vnd } from '../../lib/format';
import { notify } from '../../lib/notify';
import {
  fetchPaymentMethods,
  fetchPaymentStatus,
  recreatePayment,
  type SepayTransfer,
} from './api';
import { PaymentLogo } from './payment-logo';
import styles from './sepay-transfer.module.css';

export const paymentMethodsKey = ['payment-methods'];

/**
 * Phương thức trực tuyến đang bật; `sepay` chỉ true khi máy chủ đã cấu hình đủ tài khoản và khóa webhook.
 * Máy chủ chỉ trả cho thành viên đã đăng nhập, nên trang công khai truyền `enabled = false` cho khách.
 */
export function usePaymentMethods(enabled = true) {
  return useQuery({
    queryKey: paymentMethodsKey,
    enabled,
    staleTime: 60_000,
    queryFn: ({ signal }) => fetchPaymentMethods(signal),
  });
}

const POLL_MS = 4000;

export function usePaymentStatus(paymentId: string, enabled = true) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['payment-status', paymentId],
    enabled,
    queryFn: ({ signal }) => fetchPaymentStatus(paymentId, signal),
    refetchInterval: (query) =>
      query.state.data?.status === 'paid' ||
      query.state.data?.status === 'expired' ||
      query.state.data?.paymentClosed
        ? false
        : POLL_MS,
    refetchIntervalInBackground: false,
  });
  const finished = query.data?.status === 'paid' || query.data?.paymentClosed;
  const receiptPending = query.data?.receiptPending;
  useEffect(() => {
    if (enabled && (finished || receiptPending)) {
      // Đồng bộ cả đơn hàng, vé và giỏ khi tiền về hoặc yêu cầu không còn áp dụng.
      void client.invalidateQueries({ predicate: (item) => item.queryKey[0] !== 'payment-status' });
    }
  }, [client, enabled, finished, paymentId, receiptPending]);
  return query;
}

export function PaymentClosed() {
  return (
    <Notice tone="warning" title="Yêu cầu thanh toán không còn áp dụng">
      Không chuyển tiền theo mã này. Kiểm tra lại trạng thái và số tiền còn phải trả trước khi tiếp
      tục.
    </Notice>
  );
}

export function PaymentOnHold() {
  return (
    <Notice tone="warning" title="Tạm dừng thanh toán">
      Một lô trong lần đặt này bị thu hồi. Vui lòng không chuyển thêm tiền và chờ điều phối xác
      minh. Nếu đã chuyển, hãy chờ kết quả đối soát.
    </Notice>
  );
}

export function ReceiptPending() {
  return (
    <Notice title="Đang đối soát biên lai của bạn">
      Bạn không cần chuyển lại. Đơn được giữ cho đến khi Ban quản lý kiểm tra xong và báo kết quả.
    </Notice>
  );
}
const RING_RADIUS = 18;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

function CopyChipButton({
  value,
  ariaLabel,
  toastWhat,
}: {
  value: string;
  ariaLabel: string;
  toastWhat: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleCopy = async () => {
    try {
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        if (!legacyCopy(value)) throw new Error('Copy failed');
      }
      setCopied(true);
      notify.copied(toastWhat);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify.error(`Không thể sao chép ${toastWhat}. Hãy chọn và chép thủ công.`);
    }
  };

  return (
    <button
      type="button"
      className={styles.copyBtn}
      aria-label={ariaLabel}
      data-copied={copied ? '' : undefined}
      onClick={() => void handleCopy()}
    >
      <Icon name={copied ? 'check' : 'copy'} />
    </button>
  );
}

function remainingParts(expiresAt: string, now: number) {
  const left = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
  const minutes = Math.floor(left / 60);
  const hours = Math.floor(minutes / 60);
  const text =
    hours >= 1
      ? `${hours} giờ ${minutes % 60} phút`
      : `${minutes} phút ${String(left % 60).padStart(2, '0')} giây`;
  return { left, text };
}

export interface RecreatedSepayPayment {
  id: string;
  expiresAt: string;
  paymentRef?: string;
  amountVnd?: string;
  transfer?: SepayTransfer;
  sandbox?: boolean;
}

/** Nút mô phỏng thanh toán ở chế độ sandbox: luôn có kiểu công cụ thử nghiệm (viền đứt, nhãn "Chế độ thử"). */
export function SandboxSimulateButton({
  busy,
  onClick,
  label = 'Mô phỏng thanh toán',
}: {
  busy?: boolean;
  onClick: () => void;
  label?: string;
}) {
  return (
    <div className={styles.sandboxWrap}>
      <span className={styles.sandboxTag}>Chế độ thử</span>
      <button type="button" className={styles.sandboxBtn} disabled={busy} onClick={onClick}>
        {busy ? 'Đang mô phỏng…' : label}
      </button>
    </div>
  );
}

/**
 * Hướng dẫn chuyển khoản SePay: hai cột trong thẻ của trang chứa (trái: QR, số tiền, đếm
 * ngược; phải: các bước và hàng nhãn/giá trị có nút chép). Thăm dò `GET /api/payments/:id/status` mỗi 4 giây;
 * khi ngân hàng báo tiền về thì tự chuyển sang trạng thái xác nhận kèm toast, không tải lại trang.
 */
export function SepayTransferPanel({
  paymentId,
  transfer,
  expiresAt,
  onPaid,
  onRecreated,
  recreate,
  rebookTo,
  rebookLabel,
  paidActions,
  sandboxAction,
}: {
  paymentId: string;
  transfer: SepayTransfer;
  expiresAt: string;
  onPaid?: () => void;
  onRecreated?: (next: RecreatedSepayPayment) => void;
  recreate?: () => Promise<RecreatedSepayPayment>;
  rebookTo?: string;
  rebookLabel?: string;
  paidActions?: ReactNode;
  sandboxAction?: ReactNode;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [override, setOverride] = useState<{
    baseId: string;
    id: string;
    transfer: SepayTransfer;
    expiresAt: string;
    spanSec: number;
  } | null>(null);
  const [defaultSpanSec] = useState(() =>
    Math.max(60, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000)),
  );
  const active =
    override && override.baseId === paymentId
      ? override
      : { id: paymentId, transfer, expiresAt, spanSec: defaultSpanSec };
  const initialSpanSec = active.spanSec;
  const announcedPaid = useRef<string | null>(null);

  const status = usePaymentStatus(active.id);
  const state = status.data?.status ?? 'pending';

  useEffect(() => {
    if (state !== 'pending' || status.data?.paymentClosed) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state, status.data?.paymentClosed]);

  useEffect(() => {
    if (state !== 'paid' || announcedPaid.current === active.id) return;
    announcedPaid.current = active.id;
    notify.success('Đã xác nhận thanh toán', {
      id: `payment-paid-${active.id}`,
      description: `Khoản ${vnd(active.transfer.amountVnd)} đã được đối soát tự động.`,
    });
    onPaid?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi chuyển sang đã thanh toán
  }, [state, active.id]);

  const recreateMutation = useMutation({
    mutationFn: () => (recreate ? recreate() : recreatePayment<RecreatedSepayPayment>(active.id)),
    onSuccess: (next) => {
      if (next.transfer && next.expiresAt) {
        const spanSec = Math.max(
          60,
          Math.ceil((new Date(next.expiresAt).getTime() - Date.now()) / 1000),
        );
        setOverride({
          baseId: paymentId,
          id: next.id,
          transfer: next.transfer,
          expiresAt: next.expiresAt,
          spanSec,
        });
        setNow(Date.now());
      }
      notify.success('Đã tạo yêu cầu thanh toán mới', { id: 'payment-recreated' });
      onRecreated?.(next);
    },
    onError: (error) => {
      notify.failure(error);
    },
  });

  if (state === 'paid') {
    return (
      <div className={styles.confirmed} role="status" aria-live="polite">
        <div className={styles.checkBadge} aria-hidden="true">
          <svg viewBox="0 0 52 52" width="52" height="52" fill="none">
            <circle className={styles.checkRing} cx="26" cy="26" r="23" />
            <path className={styles.checkMark} d="M15.5 26.5 22.8 33.8 36.8 18.8" />
          </svg>
        </div>
        <h3>Đã nhận thanh toán</h3>
        <p>
          Khoản <strong>{vnd(active.transfer.amountVnd)}</strong> đã được đối soát tự động. Cảm ơn
          bạn!
        </p>
        {paidActions && <div className={styles.confirmedActions}>{paidActions}</div>}
      </div>
    );
  }

  const { left, text: remainingText } = remainingParts(active.expiresAt, now);
  const expired = state === 'expired' || left <= 0;
  const progress = Math.max(0, Math.min(1, left / Math.max(1, initialSpanSec)));
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);

  const rows: {
    label: string;
    value: string;
    copy?: string;
    ariaLabel?: string;
    toastWhat?: string;
    code?: boolean;
    note?: string;
  }[] = [
    { label: 'Ngân hàng', value: active.transfer.bankCode },
    {
      label: 'Số tài khoản',
      value: active.transfer.accountNumber,
      copy: active.transfer.accountNumber,
      ariaLabel: 'Sao chép số tài khoản',
      toastWhat: 'số tài khoản',
    },
    { label: 'Chủ tài khoản', value: active.transfer.accountName },
    {
      label: 'Số tiền',
      note: 'Nhập đúng số này',
      value: vnd(active.transfer.amountVnd),
      copy: active.transfer.amountVnd,
      ariaLabel: 'Sao chép số tiền (nhập đúng số này)',
      toastWhat: 'số tiền',
    },
    {
      label: 'Nội dung chuyển khoản',
      value: active.transfer.content,
      copy: active.transfer.content,
      ariaLabel: 'Sao chép nội dung chuyển khoản',
      toastWhat: 'nội dung chuyển khoản',
      code: true,
    },
  ];

  if (status.data?.paymentBlocked) return <PaymentOnHold />;
  if (status.data?.receiptPending) return <ReceiptPending />;
  if (status.data?.paymentClosed && !(expired && rebookTo)) return <PaymentClosed />;
  if (expired) {
    return (
      <div className={styles.expiredBox}>
        <Notice tone="warning" title="Yêu cầu thanh toán đã hết hạn">
          Không chuyển khoản theo mã cũ.{' '}
          {rebookTo
            ? 'Hãy chọn lại khung giờ còn chỗ.'
            : 'Hãy tạo yêu cầu thanh toán mới để tiếp tục.'}
        </Notice>
        {recreateMutation.isError && (
          <p className={styles.errorText} role="alert">
            {recreateMutation.error instanceof Error
              ? recreateMutation.error.message
              : 'Không thể tạo yêu cầu thanh toán mới.'}
          </p>
        )}
        <div className={styles.expiredActions}>
          {rebookTo ? (
            <ActionLink to={rebookTo}>{rebookLabel ?? 'Đặt lại vé mới'}</ActionLink>
          ) : (
            <Button
              type="button"
              busy={recreateMutation.isPending}
              onClick={() => recreateMutation.mutate()}
            >
              Tạo yêu cầu thanh toán mới
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.frame}>
      <div className={styles.card}>
        <div className={styles.qrCol}>
          <div className={styles.qrFrame}>
            <img
              className={styles.qr}
              src={active.transfer.qrUrl}
              alt={`Mã QR chuyển khoản ${vnd(active.transfer.amountVnd)} tới ${active.transfer.accountName}, nội dung ${active.transfer.content}`}
              width={268}
              height={268}
            />
          </div>
          <div className={styles.amountBlock}>
            <span className={styles.amountLabel}>Số tiền cần chuyển</span>
            <strong className={styles.amountValue}>{vnd(active.transfer.amountVnd)}</strong>
          </div>
          <div className={styles.countdown}>
            <svg
              className={styles.ring}
              viewBox="0 0 44 44"
              width="44"
              height="44"
              aria-hidden="true"
            >
              <circle className={styles.ringTrack} cx="22" cy="22" r={RING_RADIUS} />
              <circle
                className={styles.ringFill}
                cx="22"
                cy="22"
                r={RING_RADIUS}
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div className={styles.countdownText}>
              <strong>Còn {remainingText}</strong>
              <span>Hạn {dateTime(active.expiresAt)}</span>
            </div>
          </div>
        </div>

        <div className={styles.infoCol}>
          <div className={styles.providerBadge}>
            <PaymentLogo method="sepay" size="sm" />
            <span>Chuyển khoản nhanh qua SePay · VietQR</span>
          </div>
          <ol className={styles.steps}>
            <li>Mở app ngân hàng</li>
            <li>Quét mã QR</li>
            <li>Giữ nguyên nội dung chuyển khoản</li>
          </ol>

          <dl className={styles.details}>
            {rows.map((row) => (
              <div key={row.label} className={styles.detail}>
                <dt>{row.label}</dt>
                <dd className={row.code ? styles.code : undefined}>
                  {row.value}
                  {row.note && <small>{row.note}</small>}
                </dd>
                {row.copy && (
                  <CopyChipButton
                    value={row.copy}
                    ariaLabel={row.ariaLabel!}
                    toastWhat={row.toastWhat!}
                  />
                )}
              </div>
            ))}
          </dl>

          <p
            className={status.data?.reviewPending ? styles.reviewWarn : styles.pollStatus}
            role="status"
          >
            {status.data?.reviewPending ? (
              'Có khoản chuyển cần đối soát, có thể do số tiền không khớp hoặc mã đã hết hiệu lực. Vui lòng chờ tài chính xác minh trước khi chuyển thêm.'
            ) : (
              <>
                <span className={styles.pulseDot} aria-hidden="true" />
                <span>Đang chờ ngân hàng báo… Trang tự cập nhật khi nhận được tiền.</span>
              </>
            )}
          </p>
          {status.isError && (
            <p className={styles.errorText} role="alert">
              Chưa kiểm tra được trạng thái, đang thử lại…
            </p>
          )}
          {sandboxAction && <div className={styles.sandboxSlot}>{sandboxAction}</div>}
        </div>
      </div>
    </div>
  );
}
