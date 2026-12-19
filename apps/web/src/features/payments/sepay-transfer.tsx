import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Notice } from '../../components/ui';
import { dateTime, vnd } from '../../lib/format';
import { fetchPaymentMethods, fetchPaymentStatus, type SepayTransfer } from './api';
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

function CopyButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = window.setTimeout(() => setState('idle'), 2000);
    return () => window.clearTimeout(timer);
  }, [state]);
  return (
    <Button
      type="button"
      tone="quiet"
      aria-label={`Sao chép ${label}`}
      onClick={() =>
        void navigator.clipboard
          ?.writeText(value)
          .then(() => setState('done'))
          .catch(() => setState('failed'))
      }
    >
      {state === 'done' ? 'Đã chép' : state === 'failed' ? 'Chép thủ công' : 'Sao chép'}
    </Button>
  );
}

function remaining(expiresAt: string, now: number) {
  const left = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
  const minutes = Math.floor(left / 60);
  const hours = Math.floor(minutes / 60);
  return hours >= 1 ? `${hours} giờ ${minutes % 60} phút` : `${minutes} phút ${left % 60} giây`;
}

/**
 * Hướng dẫn chuyển khoản SePay: tài khoản, số tiền, nội dung (mã thanh toán) và mã QR. Cứ vài giây hỏi
 * `GET /api/payments/:id/status`; khi SePay báo tiền về và API đối soát xong thì trang tự cập nhật, không tải lại.
 */
export function SepayTransferPanel({
  paymentId,
  transfer,
  expiresAt,
  onPaid,
}: {
  paymentId: string;
  transfer: SepayTransfer;
  expiresAt: string;
  onPaid?: () => void;
}) {
  const client = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const status = useQuery({
    queryKey: ['payment-status', paymentId],
    queryFn: ({ signal }) => fetchPaymentStatus(paymentId, signal),
    refetchInterval: (query) =>
      query.state.data?.status === 'paid' || query.state.data?.status === 'expired'
        ? false
        : POLL_MS,
    refetchIntervalInBackground: false,
  });
  const state = status.data?.status ?? 'pending';
  useEffect(() => {
    if (state !== 'pending') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state]);
  useEffect(() => {
    if (state !== 'paid') return;
    // Đơn hàng, vé và giỏ ở các trang khác đã đổi trạng thái: làm mới dữ liệu đang hiển thị.
    void client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'payment-status' });
    onPaid?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi chuyển sang đã thanh toán
  }, [state]);

  if (state === 'paid')
    return (
      <Notice tone="success" title="Đã nhận thanh toán">
        Khoản {vnd(transfer.amountVnd)} đã được đối soát tự động. Cảm ơn bạn!
      </Notice>
    );
  const expired = state === 'expired' || new Date(expiresAt).getTime() <= now;
  const rows: { label: string; value: string; copy?: string; code?: boolean }[] = [
    { label: 'Ngân hàng', value: transfer.bankCode },
    { label: 'Số tài khoản', value: transfer.accountNumber, copy: transfer.accountNumber },
    { label: 'Chủ tài khoản', value: transfer.accountName },
    {
      label: 'Số tiền (nhập đúng số này)',
      value: vnd(transfer.amountVnd),
      copy: transfer.amountVnd,
    },
    { label: 'Nội dung chuyển khoản', value: transfer.content, copy: transfer.content, code: true },
  ];
  return (
    <div className={styles.box}>
      {expired ? (
        <Notice tone="warning" title="Yêu cầu thanh toán đã hết hạn">
          Đừng chuyển khoản theo thông tin này nữa. Hãy tạo yêu cầu thanh toán mới.
        </Notice>
      ) : (
        <p className={styles.note}>
          Hạn thanh toán {dateTime(expiresAt)} · còn <strong>{remaining(expiresAt, now)}</strong>
        </p>
      )}
      <div className={styles.layout}>
        <dl className={styles.details}>
          {rows.map((row) => (
            <div key={row.label} className={styles.detail}>
              <dt>{row.label}</dt>
              <dd className={row.code ? styles.code : undefined}>{row.value}</dd>
              {row.copy && <CopyButton value={row.copy} label={row.label.toLowerCase()} />}
            </div>
          ))}
        </dl>
        {!expired && (
          <img
            className={styles.qr}
            src={transfer.qrUrl}
            alt={`Mã QR chuyển khoản ${vnd(transfer.amountVnd)} tới ${transfer.accountName}, nội dung ${transfer.content}`}
            width={208}
            height={208}
          />
        )}
      </div>
      {!expired && (
        <p className={styles.note} role="status">
          {status.data?.reviewPending
            ? 'Đã nhận một khoản chuyển khoản nhưng số tiền không khớp; bộ phận tài chính sẽ đối soát và hoàn tiền. Bạn có thể chuyển lại đúng số tiền.'
            : 'Giữ nguyên nội dung chuyển khoản. Trang sẽ tự cập nhật khi ngân hàng báo đã nhận tiền, thường trong vài giây.'}
        </p>
      )}
      {status.isError && (
        <p className={styles.note} role="alert">
          Chưa kiểm tra được trạng thái, đang thử lại…
        </p>
      )}
    </div>
  );
}
