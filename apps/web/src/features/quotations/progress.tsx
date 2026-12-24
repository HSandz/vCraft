import { Icon } from '../../components/icons';
import { dateTime } from '../../lib/format';
import styles from '../workspace/workspace.module.css';
import { requestFlow, requestStages, type RequestStatus } from './api';
import local from './progress.module.css';

type StepState = 'done' | 'current' | 'stopped' | 'upcoming';

/**
 * Bước mà yêu cầu Đã hủy/Không thành dừng lại: trạng thái trước khi chuyển sang trạng thái kết thúc, lấy từ
 * lịch sử trạng thái của API. Khi không có lịch sử (nhà vườn không nhận được lịch sử) dùng `fallback`.
 */
export function stoppedStep(
  status: RequestStatus,
  history: { from: string | null; to: string }[] | undefined,
  fallback: RequestStatus,
): RequestStatus {
  const last = history?.findLast((entry) => entry.to === status)?.from;
  return requestFlow.includes(last as never) ? (last as RequestStatus) : fallback;
}

/**
 * Sáu bước của yêu cầu, phân biệt rõ đã xong / đang ở / chưa tới bằng dấu, đường viền và chữ chú thích
 * (không chỉ bằng màu). Yêu cầu Đã hủy hoặc Không thành đánh dấu bước nó dừng lại.
 */
export function RequestSteps({
  status,
  stoppedAt,
  vertical = false,
}: {
  status: RequestStatus;
  stoppedAt: RequestStatus;
  vertical?: boolean;
}) {
  const ended = status === 'cancelled' || status === 'unfulfilled';
  const position = requestFlow.indexOf(
    (ended ? stoppedAt : status) as (typeof requestFlow)[number],
  );
  return (
    <ol
      className={`${styles.steps} ${local.list} ${vertical ? local.vertical : ''}`.trim()}
      aria-label="Sáu bước của yêu cầu"
    >
      {requestFlow.map((key, index) => {
        const isTerminalDelivered =
          !ended && index === position && index === requestFlow.length - 1;
        const state: StepState =
          index < position || isTerminalDelivered
            ? 'done'
            : index > position
              ? 'upcoming'
              : ended
                ? 'stopped'
                : 'current';
        return (
          <li
            key={key}
            data-state={state}
            aria-current={
              state === 'current' || state === 'stopped' || isTerminalDelivered ? 'step' : undefined
            }
          >
            <span className={styles.stepMark} aria-hidden="true">
              {state === 'done' ? <Icon name="check" /> : state === 'stopped' ? '×' : index + 1}
            </span>
            <span className={styles.stepName}>{requestStages[key]}</span>
            <small className={styles.stepNote}>
              {
                {
                  done: isTerminalDelivered ? 'Hoàn tất' : 'Đã xong',
                  current: 'Đang ở bước này',
                  stopped: `Dừng tại đây · ${requestStages[status]}`,
                  upcoming: 'Chưa tới',
                }[state]
              }
            </small>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Lý do dừng của yêu cầu Đã hủy ("Lý do hủy") hoặc Không thành ("Lý do"), có nhãn để không đứng trơ trọi
 * giữa trang. Không hiện gì nếu yêu cầu chưa dừng hoặc API không có lý do.
 */
export function EndReason({
  status,
  reason,
}: {
  status: RequestStatus;
  reason: string | null | undefined;
}) {
  if (!reason || (status !== 'cancelled' && status !== 'unfulfilled')) return null;
  return (
    <p className={styles.endReason}>
      <strong>{status === 'cancelled' ? 'Lý do hủy' : 'Lý do'}</strong>: {reason}
    </p>
  );
}

/** Hạn nhận chào giá; nếu yêu cầu từng được gia hạn thì ghi thêm hạn ban đầu (QT-BG-20), cho cả khách mua và nhà vườn. */
export function DeadlineValue({
  deadline,
  original,
  empty,
}: {
  deadline: string | null;
  original?: string | null;
  empty?: string;
}) {
  return (
    <>
      {dateTime(deadline, empty)}
      {original && (
        <>
          <br />
          <span className={styles.meta}>Đã gia hạn từ {dateTime(original)}</span>
        </>
      )}
    </>
  );
}
