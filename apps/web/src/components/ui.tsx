import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError } from '../lib/api';
import type { Media, Visit } from '../lib/types';
import styles from './ui.module.css';
import { Icon, type IconName } from './icons';
import { StatusDot } from './design';
import { InkIllustration, PaperTexture, type InkName } from './ornament';

export function Button({
  children,
  tone = 'primary',
  busy = false,
  disabled,
  className = '',
  onClick,
  ...props
}: React.ComponentPropsWithRef<'button'> & {
  /** `dangerQuiet` cho thao tác hủy/xóa/từ chối ngoài hộp thoại; nút đỏ đặc `danger` chỉ dùng trong hộp thoại. */
  tone?: 'primary' | 'secondary' | 'quiet' | 'danger' | 'dangerQuiet';
  busy?: boolean;
}) {
  const isBusy = Boolean(busy);
  const isTrulyDisabled = Boolean(disabled) && !isBusy;
  return (
    <button
      {...props}
      disabled={isTrulyDisabled}
      aria-disabled={isBusy ? 'true' : props['aria-disabled']}
      aria-busy={isBusy || undefined}
      onClick={(event) => {
        if (isBusy) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClick?.(event);
      }}
      className={`${styles.button} ${styles[tone]} ${isBusy ? styles.busy : ''} ${className}`.trim()}
    >
      {isBusy && <span className={styles.spinner} aria-hidden="true" />}
      {children}
    </button>
  );
}
export function ActionLink({
  to,
  children,
  quiet = false,
  tone,
  state,
  className = '',
}: {
  to: string;
  children: ReactNode;
  quiet?: boolean;
  tone?: 'primary' | 'secondary' | 'quiet';
  state?: unknown;
  className?: string;
}) {
  const resolvedTone = tone ?? (quiet ? 'quiet' : 'primary');
  return (
    <Link
      className={`${styles.button} ${styles[resolvedTone]} ${className}`.trim()}
      data-quiet={resolvedTone === 'quiet' || undefined}
      state={state}
      to={to}
    >
      {children}
    </Link>
  );
}

export type NoticeTone = 'success' | 'info' | 'warning' | 'error';

const NOTICE_ICONS: Record<NoticeTone, IconName> = {
  success: 'checkCircle',
  info: 'info',
  warning: 'alertTriangle',
  error: 'xCircle',
};

export function Notice({
  tone = 'info',
  title,
  children,
  action,
  focusRef,
  tabIndex,
  className = '',
}: {
  tone?: NoticeTone;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  focusRef?: Ref<HTMLDivElement>;
  tabIndex?: number;
  className?: string;
}) {
  const isAlert = tone === 'warning' || tone === 'error';
  return (
    <div
      ref={focusRef}
      tabIndex={tabIndex}
      role={isAlert ? 'alert' : 'status'}
      className={`${styles.notice} ${styles[`notice_${tone}`]} ${className}`.trim()}
    >
      <span className={styles.noticeIcon} aria-hidden="true">
        <Icon name={NOTICE_ICONS[tone]} />
      </span>
      <div className={styles.noticeBody}>
        {title && <strong className={styles.noticeTitle}>{title}</strong>}
        <div className={styles.noticeText}>{children}</div>
        {action && <div className={styles.noticeAction}>{action}</div>}
      </div>
    </div>
  );
}

export type PillTone = 'success' | 'info' | 'warn' | 'danger' | 'accent' | 'neutral';

const STATUS_PILL_MAP: Record<string, { tone: PillTone; label: string }> = {
  draft: { tone: 'neutral', label: 'Nháp' },
  sent: { tone: 'info', label: 'Đã gửi' },
  bidding: { tone: 'info', label: 'Đang nhận chào giá' },
  submitted: { tone: 'info', label: 'Đã nộp' },
  pending: { tone: 'warn', label: 'Chờ xử lý' },
  pending_buyer: { tone: 'accent', label: 'Chờ khách mua' },
  awaiting_buyer: { tone: 'accent', label: 'Chờ khách mua' },
  pending_artisan: { tone: 'warn', label: 'Chờ nhà vườn' },
  pending_confirmation: { tone: 'accent', label: 'Chờ xác nhận' },
  awaiting_confirmation: { tone: 'accent', label: 'Chờ xác nhận' },
  coordination_requested: { tone: 'accent', label: 'Chờ BQL điều phối' },
  open: { tone: 'info', label: 'Đang mở' },
  accepted: { tone: 'success', label: 'Đã chấp nhận' },
  in_production: { tone: 'info', label: 'Đang sản xuất' },
  delivered: { tone: 'success', label: 'Đã giao' },
  completed: { tone: 'success', label: 'Hoàn tất' },
  published: { tone: 'success', label: 'Đã công bố' },
  active: { tone: 'success', label: 'Hoạt động' },
  visible: { tone: 'success', label: 'Đang hiển thị' },
  verified: { tone: 'success', label: 'Đã xác minh' },
  closed: { tone: 'neutral', label: 'Đã đóng' },
  hidden: { tone: 'neutral', label: 'Đang ẩn' },
  expired: { tone: 'neutral', label: 'Hết hạn' },
  superseded: { tone: 'neutral', label: 'Đã thay thế' },
  cancelled: { tone: 'danger', label: 'Đã hủy' },
  rejected: { tone: 'danger', label: 'Bị từ chối' },
  revoked: { tone: 'danger', label: 'Bị thu hồi' },
  suspended: { tone: 'danger', label: 'Tạm khóa' },
  removed: { tone: 'danger', label: 'Đã gỡ' },
  unfulfilled: { tone: 'danger', label: 'Không thành' },
  failed: { tone: 'danger', label: 'Không thành' },
  late: { tone: 'danger', label: 'Trễ hạn' },
  pending_payment: { tone: 'warn', label: 'Chờ thanh toán' },
  awaiting_deposit: { tone: 'warn', label: 'Chờ đặt cọc' },
  confirmed: { tone: 'info', label: 'Đã xác nhận' },
  preparing: { tone: 'info', label: 'Đang chuẩn bị' },
  in_transit: { tone: 'info', label: 'Đang giao' },
  disputed: { tone: 'danger', label: 'Đang khiếu nại' },
  refunded: { tone: 'neutral', label: 'Đã hoàn tiền' },
  your_turn: { tone: 'accent', label: 'Đến lượt bạn' },
  unread: { tone: 'accent', label: 'Chưa đọc' },
};

export function StatusPill({
  status,
  label,
  className = '',
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const mapped = STATUS_PILL_MAP[status] ?? { tone: 'neutral' as PillTone, label: status };
  return (
    <span className={`${styles.pill} ${styles[`pill_${mapped.tone}`]} ${className}`.trim()}>
      {label ?? mapped.label}
    </span>
  );
}

export function ListRow({
  to,
  title,
  heading,
  meta,
  statuses,
  right,
  note,
  accent,
  action,
  className = '',
}: {
  to?: string;
  title: string;
  heading?: 'h2' | 'h3';
  meta?: ReactNode;
  statuses?: ReactNode;
  right?: ReactNode;
  note?: ReactNode;
  accent?: 'turn' | 'late';
  action?: ReactNode;
  className?: string;
}) {
  const accentClass = accent === 'turn' ? styles.rowTurn : accent === 'late' ? styles.rowLate : '';
  const headline = to ? (
    <Link to={to} className={styles.rowLink}>
      {title}
    </Link>
  ) : (
    title
  );
  return (
    <li className={`${styles.listRow} ${accentClass} ${className}`.trim()}>
      <div className={styles.rowMain}>
        <div className={styles.rowHeader}>
          {heading === 'h2' ? (
            <h2 className={styles.rowTitle}>{headline}</h2>
          ) : heading === 'h3' ? (
            <h3 className={styles.rowTitle}>{headline}</h3>
          ) : to ? (
            headline
          ) : (
            <span className={styles.rowTitle}>{title}</span>
          )}
        </div>
        {meta && <div className={styles.rowMeta}>{meta}</div>}
        {(accent || statuses) && (
          <div className={styles.rowBadges}>
            {accent === 'turn' && <StatusPill status="your_turn" />}
            {accent === 'late' && <StatusPill status="late" />}
            {statuses}
          </div>
        )}
        {note && <div className={styles.rowNote}>{note}</div>}
      </div>
      {(right || action) && (
        <div className={styles.rowAside}>
          {right && <div className={styles.rowRight}>{right}</div>}
          {action && <div className={styles.rowAction}>{action}</div>}
        </div>
      )}
    </li>
  );
}
export function Loading({ label = 'Đang tải nội dung…' }: { label?: string }) {
  return (
    <div className={`${styles.state} ${styles.stateLoading}`} role="status">
      <span className={styles.loader} />
      {label}
    </div>
  );
}
export function Empty({
  title = 'Chưa có nội dung',
  illustration = 'chrysanthemum-8',
  children,
}: {
  title?: string;
  illustration?: InkName | null;
  children: ReactNode;
}) {
  return (
    <div className={styles.state}>
      {illustration && (
        <InkIllustration name={illustration} size={76} className={styles.stateInk} />
      )}
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
export function NotFound() {
  return (
    <PaperTexture variant="giay-do" as="section" className={styles.notFound}>
      <title>Không tìm thấy trang · vBloom</title>
      <div className={styles.notFoundInner}>
        <InkIllustration name="bicycle" size={148} className={styles.notFoundInk} />
        <div>
          <p className={styles.notFoundCode}>404</p>
          <h1>Lối này chưa có hoa.</h1>
          <p className={styles.notFoundLead}>
            Xe đạp chở hoa lạc vào con ngõ chưa mở. Bạn có thể quay về trang chủ, mở bản đồ làng hoa
            hoặc xem các lứa hoa đang mùa.
          </p>
          <div className={styles.notFoundActions}>
            <ActionLink to="/">Về trang chủ</ActionLink>
            <ActionLink to="/ban-do" tone="secondary">
              Mở bản đồ làng hoa
            </ActionLink>
            <ActionLink to="/hoa" quiet>
              Xem danh mục hoa
            </ActionLink>
          </div>
        </div>
      </div>
    </PaperTexture>
  );
}
export function ErrorState({ error, retry }: { error: Error; retry?: () => void }) {
  const location = useLocation();
  if (error instanceof ApiError && error.status === 404) return <NotFound />;
  const unauthorized = error instanceof ApiError && error.status === 401;
  return (
    <div className={styles.state} role="alert">
      <InkIllustration name="lamp-post" size={76} className={styles.stateInk} />
      <h2>
        {unauthorized
          ? 'Mời bạn đăng nhập'
          : error instanceof ApiError && error.status === 403
            ? 'Bạn không đủ quyền xem nội dung này'
            : 'Chưa tải được nội dung'}
      </h2>
      <p>
        {error instanceof ApiError
          ? error.message
          : 'Kết nối bị gián đoạn. Hãy kiểm tra mạng và thử lại.'}
      </p>
      {unauthorized ? (
        <ActionLink
          to={`/dang-nhap?tiep-tuc=${encodeURIComponent(location.pathname + location.search)}`}
        >
          Đăng nhập để tiếp tục
        </ActionLink>
      ) : (
        // type="button": ErrorState có thể nằm trong <form> (đếm nhà vườn, danh sách sản phẩm); "Thử lại" không được gửi form.
        retry && (
          <Button type="button" onClick={retry}>
            Thử lại
          </Button>
        )
      )}
    </div>
  );
}
export function Field({
  name,
  label,
  labelAction,
  error,
  hint,
  liveHint,
  children,
}: {
  name: string;
  label: string;
  labelAction?: ReactNode;
  error?: string[];
  hint?: string;
  /** Gợi ý đổi theo giá trị đang nhập (ví dụ quy đổi bó ↔ cành): được đọc lại cho trình đọc màn hình. */
  liveHint?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      {labelAction ? (
        <div className={styles.labelRow}>
          <label htmlFor={name}>{label}</label>
          <span className={styles.labelAction}>{labelAction}</span>
        </div>
      ) : (
        <label htmlFor={name}>{label}</label>
      )}
      {children}
      {hint && (
        <small id={`${name}-hint`} role={liveHint ? 'status' : undefined}>
          {hint}
        </small>
      )}
      {error?.length ? (
        <span id={`${name}-error`} className={styles.fieldError} role="alert">
          {error.join(' ')}
        </span>
      ) : null}
    </div>
  );
}
export function Photo({
  media,
  alt,
  large = false,
  eager = false,
  className = '',
  ratio,
  sizes,
  priority = false,
  mobileMedium = false,
}: {
  media?: Media | null;
  alt: string;
  large?: boolean;
  eager?: boolean;
  className?: string;
  ratio?: '1/1' | '4/5' | '3/2' | '2/3' | '16/9';
  sizes?: string;
  priority?: boolean;
  mobileMedium?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = media ? (large ? media.medium : media.thumb) : null;
  if (!src || src === failedSrc)
    return (
      <div
        className={`${styles.photoFallback} ${className}`}
        style={ratio ? { aspectRatio: ratio } : undefined}
        role="img"
        aria-label={alt}
      >
        <Icon name="flower" />
        <small>Ảnh chưa khả dụng</small>
      </div>
    );
  const width = (edge: number) =>
    Math.round(media!.width * Math.min(1, edge / Math.max(media!.width, media!.height)));
  const thumbWidth = width(480);
  const mediumWidth = width(960);
  const listSources =
    thumbWidth < mediumWidth
      ? `${media!.thumb} ${thumbWidth}w, ${media!.medium} ${mediumWidth}w`
      : `${media!.medium} ${mediumWidth}w`;
  const detailSources =
    mediumWidth < media!.width
      ? `${media!.medium} ${mediumWidth}w, ${media!.large} ${media!.width}w`
      : `${media!.medium} ${mediumWidth}w`;
  const responsiveSizes = sizes ?? (eager || priority ? '100vw' : 'auto, 100vw');
  const img = (
    <img
      style={ratio ? { aspectRatio: ratio, height: 'auto' } : undefined}
      width={media?.width}
      height={media?.height}
      sizes={responsiveSizes}
      srcSet={large ? detailSources : listSources}
      fetchPriority={priority ? 'high' : undefined}
      className={`${styles.photo} ${className}`}
      src={src}
      alt={media?.alt || alt}
      loading={eager || priority ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailedSrc(src)}
    />
  );
  return mobileMedium && large ? (
    <picture>
      <source media="(max-width: 767px)" srcSet={listSources} sizes={responsiveSizes} />
      {img}
    </picture>
  ) : (
    img
  );
}
export { Chip, Segmented, Sheet, StatusDot, PriceTag, LotStamp } from './design';
export function VisitBadge({ visit }: { visit: Visit }) {
  return <StatusDot state={visit.state}>{visit.label}</StatusDot>;
}
export function ConfirmDialog({
  open,
  title,
  children,
  busy,
  confirmLabel = 'Xác nhận',
  danger,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  busy?: boolean;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open) {
      // Tiêu điểm đầu tiên rơi vào hành động an toàn ("Quay lại"), không phải nút gây hệ quả.
      ref.current?.querySelector('[data-safe-action]')?.setAttribute('autofocus', '');
      if (!ref.current?.open) ref.current?.showModal();
    } else if (ref.current?.open) ref.current.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      onCancel={(event) => {
        if (busy) event.preventDefault();
        else onClose();
      }}
      aria-labelledby={titleId}
    >
      <h2 id={titleId}>{title}</h2>
      <div>{children}</div>
      <div className={styles.actions}>
        <Button type="button" tone="quiet" data-safe-action disabled={busy} onClick={onClose}>
          Quay lại
        </Button>
        <Button type="button" tone={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>
          {busy ? 'Đang xử lý…' : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
export function Pagination({
  total,
  size,
  page,
  onPage,
}: {
  total: number;
  size: number;
  page: number;
  onPage: (page: number) => void;
}) {
  if (total <= size && page === 1) return null;
  return (
    <nav className={styles.pagination} aria-label="Phân trang">
      <Button
        type="button"
        tone="secondary"
        className={styles.pagerButton}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Trang trước
      </Button>
      <span>
        Trang {page} / {Math.max(1, Math.ceil(total / size))}
      </span>
      <Button
        type="button"
        tone="secondary"
        className={styles.pagerButton}
        disabled={page * size >= total}
        onClick={() => onPage(page + 1)}
      >
        Trang sau
      </Button>
    </nav>
  );
}
