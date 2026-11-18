import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError } from '../lib/api';
import type { Media, Visit } from '../lib/types';
import styles from './ui.module.css';
import { BrandImage } from './brand-image';
import { StatusDot } from './design';

export function Button({
  children,
  tone = 'primary',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'secondary' | 'quiet' | 'danger';
}) {
  return (
    <button {...props} className={`${styles.button} ${styles[tone]} ${props.className ?? ''}`}>
      {children}
    </button>
  );
}
export function ActionLink({
  to,
  children,
  quiet = false,
}: {
  to: string;
  children: ReactNode;
  quiet?: boolean;
}) {
  return (
    <Link className={`${styles.button} ${quiet ? styles.quiet : styles.primary}`} to={to}>
      {children}
    </Link>
  );
}
export function Loading({ label = 'Đang tải nội dung…' }: { label?: string }) {
  return (
    <div className={styles.state} role="status">
      <span className={styles.loader} />
      {label}
    </div>
  );
}
export function Empty({
  title = 'Chưa có nội dung',
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.state}>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
export function NotFound() {
  return (
    <section className={styles.notFound} data-theme="dark">
      <title>Không tìm thấy trang · vBloom</title>
      <BrandImage name="dusk-path" alt="Lối đi giữa những luống hoa lúc chạng vạng" priority />
      <div>
        <p>404</p>
        <h1>Lối này chưa có hoa.</h1>
        <div className={styles.notFoundActions}>
          <ActionLink to="/">Về trang chủ</ActionLink>
          <ActionLink to="/hoa" quiet>
            Xem danh mục hoa
          </ActionLink>
        </div>
      </div>
    </section>
  );
}
export function ErrorState({ error, retry }: { error: Error; retry?: () => void }) {
  const location = useLocation();
  if (error instanceof ApiError && error.status === 404) return <NotFound />;
  const unauthorized = error instanceof ApiError && error.status === 401;
  return (
    <div className={styles.state} role="alert">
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
        retry && <Button onClick={retry}>Thử lại</Button>
      )}
    </div>
  );
}
export function Field({
  name,
  label,
  error,
  hint,
  children,
}: {
  name: string;
  label: string;
  error?: string[];
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      {children}
      {hint && <small id={`${name}-hint`}>{hint}</small>}
      {error && (
        <span id={`${name}-error`} className={styles.fieldError} role="alert">
          {error.join(' ')}
        </span>
      )}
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
  caption = false,
  mobileMedium = false,
}: {
  media?: Media | null;
  alt: string;
  large?: boolean;
  eager?: boolean;
  className?: string;
  ratio?: '1/1' | '4/5' | '3/2' | '2/3';
  sizes?: string;
  priority?: boolean;
  caption?: boolean;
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
        ✿<small>Ảnh chưa khả dụng</small>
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
  const photo =
    mobileMedium && large ? (
      <picture>
        <source media="(max-width: 767px)" srcSet={listSources} sizes={responsiveSizes} />
        {img}
      </picture>
    ) : (
      img
    );
  return caption ? (
    <figure className={styles.figure}>
      {photo}
      <figcaption>Ảnh minh họa AI</figcaption>
    </figure>
  ) : (
    photo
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
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open) {
      ref.current?.querySelector('button')?.setAttribute('autofocus', '');
      ref.current?.showModal();
    } else ref.current?.close();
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
        <Button tone="quiet" autoFocus disabled={busy} onClick={onClose}>
          Quay lại
        </Button>
        <Button disabled={busy} onClick={onConfirm}>
          {busy ? 'Đang xử lý…' : 'Xác nhận'}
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
      <Button tone="quiet" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Trang trước
      </Button>
      <span>
        Trang {page} / {Math.max(1, Math.ceil(total / size))}
      </span>
      <Button tone="quiet" disabled={page * size >= total} onClick={() => onPage(page + 1)}>
        Trang sau
      </Button>
    </nav>
  );
}
