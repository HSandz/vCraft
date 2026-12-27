import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { dismissOnBackdrop } from '../../components/light-dismiss';
import { usePanelDialog } from '../../components/panel-presence';
import { Button, ErrorState, Notice } from '../../components/ui';
import uiStyles from '../../components/ui.module.css';
import { ApiError } from '../../lib/api';
import { notify } from '../../lib/notify';
import type { TwoFactorStatus } from '../auth/api';
import { TwoFactor, useFactorStatus } from '../auth/two-factor';
import { Command, type CommandProps } from '../workspace/forms';
import {
  formatPaymentRef,
  isFactorStatusQueryKey,
  isTwoFactorRequiredError,
  resolveFactorGate,
  revokeCachedFactorStatus,
  splitDateTime,
  type FactorGateState,
} from './finance-rules';
import styles from './finance.module.css';

/**
 * Thu hồi cờ `verified` trong cache và đánh dấu cần tải lại `GET /api/auth/2fa` ngay khi API ghi
 * trả `403 TWO_FACTOR_REQUIRED` (ví dụ sau khi phiên 2FA hết hạn 10 phút).
 */
export function revokeFactorSession(client: QueryClient) {
  client.setQueriesData<TwoFactorStatus>(
    { predicate: ({ queryKey }) => isFactorStatusQueryKey(queryKey) },
    revokeCachedFactorStatus,
  );
  void client.invalidateQueries({
    predicate: ({ queryKey }) => isFactorStatusQueryKey(queryKey),
  });
}

function legacyCopy(value: string) {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = value;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

/** Khối cổng 2FA ngay trong ngữ cảnh khoản đang xử lý, không mở hộp xác nhận khi chưa đủ điều kiện. */
export function FactorGateBox({
  state,
  actionText,
  expired = false,
  error,
  retrying = false,
  onRetry,
}: {
  state: Exclude<FactorGateState, 'ready'>;
  actionText: string;
  expired?: boolean;
  error?: Error | null;
  retrying?: boolean;
  onRetry?: () => void;
}) {
  if (state === 'loading') {
    return (
      <div className={styles.factorGate} role="status">
        <p className={styles.factorGateLead}>Đang kiểm tra trạng thái xác thực hai bước…</p>
      </div>
    );
  }
  if (state === 'error') {
    if (error instanceof ApiError && error.status === 401) {
      return (
        <div className={styles.factorGate}>
          <ErrorState error={error} retry={onRetry} />
        </div>
      );
    }
    return (
      <div className={styles.factorGate}>
        <Notice
          tone="error"
          title="Không kiểm tra được trạng thái xác thực hai bước"
          action={
            onRetry && (
              <Button type="button" tone="secondary" busy={retrying} onClick={onRetry}>
                Kiểm tra lại 2FA
              </Button>
            )
          }
        >
          {error?.message ||
            'Kết nối bị gián đoạn nên chưa thể mở lệnh duyệt hoặc ghi nhận. Hãy thử kiểm tra lại.'}
        </Notice>
      </div>
    );
  }
  return (
    <div className={styles.factorGate}>
      <p className={styles.factorGateLead} role={expired ? 'alert' : undefined}>
        <Icon name="alertTriangle" />
        <span>
          {state === 'setup'
            ? `Thiết lập xác thực hai bước để ${actionText}. Hoàn tất xong bạn tiếp tục ngay tại khoản này.`
            : expired
              ? `Phiên xác thực hai bước (10 phút) đã hết hạn. Xác thực lại để tiếp tục ${actionText}; thao tác trước chưa được gửi.`
              : `Xác thực phiên hai bước để ${actionText}. Xác thực xong lệnh sẽ mở ngay tại khoản này.`}
        </span>
      </p>
      {/* Khi chưa thiết lập, `inline={false}` hiện thẳng luồng nhập mật khẩu → QR → bật 2FA ngay tại chỗ. */}
      <TwoFactor inline={state === 'verify'} />
    </div>
  );
}

/**
 * Hộp thoại xác thực 2FA tại chỗ cho tab Rút tiền và Hoàn tiền: hoàn tất xong tự đóng và giữ nguyên
 * trang/dòng đang làm việc để mở khóa ngay nút thao tác (không tự gửi lại thao tác ghi cũ).
 */
export function FactorStepUpDialog({
  title,
  actionText,
  expired = false,
  onClose,
}: {
  title: string;
  actionText: string;
  expired?: boolean;
  onClose: () => void;
}) {
  const closed = useRef(false);
  const closeOnce = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    onClose();
  }, [onClose]);
  const { ref, onClose: handleClose, inert } = usePanelDialog(true, closeOnce);
  const status = useFactorStatus();
  const state = resolveFactorGate(status.data, status.isError);
  const [lastVisibleState, setLastVisibleState] = useState<Exclude<FactorGateState, 'ready'>>(
    state === 'ready' ? 'loading' : state,
  );
  if (state !== 'ready' && state !== lastVisibleState) {
    setLastVisibleState(state);
  }

  useEffect(() => {
    if (state === 'ready' && !closed.current) {
      closeOnce();
    }
  }, [state, closeOnce]);

  return (
    <dialog
      ref={ref}
      inert={inert}
      {...{ closedby: 'any' }}
      className={`${uiStyles.dialog} ${styles.sheet}`}
      aria-labelledby="factor-dialog-title"
      onClick={dismissOnBackdrop}
      onClose={handleClose}
    >
      <h2 id="factor-dialog-title">{title}</h2>
      {(state !== 'ready' || inert) && (
        <FactorGateBox
          state={state === 'ready' ? lastVisibleState : state}
          actionText={actionText}
          expired={expired}
          error={status.error}
          retrying={status.isFetching}
          onRetry={() => void status.refetch()}
        />
      )}
      <div className={styles.sheetActions}>
        <Button type="button" tone="quiet" onClick={closeOnce}>
          Đóng
        </Button>
      </div>
    </dialog>
  );
}

/**
 * Xử lý lỗi `403 TWO_FACTOR_REQUIRED` cho lệnh ghi tài chính: thu hồi và làm mới `GET /api/auth/2fa`,
 * báo nơi gọi mở bước xác minh đúng khoản, và trả `true` để `Command` đóng hộp thoại xác nhận ngay
 * (không tự gửi lại thao tác ghi).
 */
export function handleFinanceCommandError(
  error: unknown,
  client: QueryClient,
  onFactorExpired: () => void,
): boolean {
  if (!isTwoFactorRequiredError(error)) return false;
  revokeFactorSession(client);
  onFactorExpired();
  return true;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type FinanceCommandProps = DistributiveOmit<CommandProps, 'dialogFields' | 'onCommandError'> & {
  confirm: ReactNode;
  onFactorExpired: () => void;
};

/**
 * Lớp bọc ngắn quanh `Command` cho thao tác ghi tài chính yêu cầu phiên 2FA (biên lai, rút tiền,
 * hoàn tiền), tách riêng logic phục hồi `403 TWO_FACTOR_REQUIRED` trong module thanh toán.
 */
export function FinanceCommand({ onFactorExpired, ...props }: FinanceCommandProps) {
  const client = useQueryClient();
  return (
    <Command
      {...props}
      dialogFields
      onCommandError={(error) => handleFinanceCommandError(error, client, onFactorExpired)}
    />
  );
}

/** Hiển thị cụm ngày dd/mm/yyyy nguyên vẹn và tách giờ HH:mm xuống dòng riêng. */
export function DateTimeCell({ value }: { value: string | null | undefined }) {
  const { day, time } = splitDateTime(value);
  return (
    <span className={styles.dateStack}>
      <span className={styles.dateDay}>{day}</span>
      {time && <span className={styles.dateTime}>{time}</span>}
    </span>
  );
}

/**
 * Hiển thị mã tham chiếu giao dịch: giữ nguyên cụm nhận diện trên một dòng, có nút xem đầy đủ (không cần
 * trỏ chuột) khi mã dài và nút sao chép toàn bộ mã.
 */
export function PaymentRefCell({ code, what = 'mã tham chiếu' }: { code: string; what?: string }) {
  const { short, truncated } = formatPaymentRef(code);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      try {
        await navigator.clipboard.writeText(code);
      } catch {
        if (!legacyCopy(code)) throw new Error('Copy failed');
      }
      setCopied(true);
      notify.copied(what);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify.error(`Không thể sao chép ${what}. Hãy mở xem đủ và chép thủ công.`);
    }
  };

  return (
    <div className={styles.refWrap}>
      <div className={styles.refRow}>
        {truncated && !expanded ? (
          <code className={styles.refCode} title={code}>
            <span aria-hidden="true">{short}</span>
            <span className={styles.srOnly}>{code}</span>
          </code>
        ) : (
          <code className={expanded ? styles.fullRef : styles.refCode}>{code}</code>
        )}
        <span className={styles.refTools}>
          {truncated && (
            <button
              type="button"
              className={styles.refBtn}
              aria-expanded={expanded}
              aria-label={expanded ? `Thu gọn ${what} ${code}` : `Xem đủ ${what} ${code}`}
              onClick={() => setExpanded((old) => !old)}
            >
              {expanded ? 'Thu gọn' : 'Xem đủ'}
            </button>
          )}
          <button
            type="button"
            className={styles.copyBtn}
            aria-label={`Sao chép ${what} ${code}`}
            data-copied={copied ? '' : undefined}
            onClick={() => void copy()}
          >
            <Icon name={copied ? 'check' : 'copy'} />
          </button>
        </span>
      </div>
    </div>
  );
}
