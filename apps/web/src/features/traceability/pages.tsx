import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { useState } from 'react';
import { ApiError } from '../../lib/api';
import { date, unitName } from '../../lib/format';
import { ActionLink, Button, Empty, ErrorState, Field, Loading, Photo } from '../../components/ui';
import { getTrace, type Trace } from './api';
import { PageIntro } from '../catalog/components';
import common from '../catalog/catalog.module.css';
import styles from './trace.module.css';

export function LookupPage() {
  const [error, setError] = useState('');
  const navigate = useNavigate();
  return (
    <div className={styles.lookup}>
      <PageIntro title="Theo dấu một lứa hoa">
        Nhập mã in trên tem để đọc câu chuyện và nhật ký của đúng lô hoa bạn đang cầm.
      </PageIntro>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const code = String(new FormData(event.currentTarget).get('code')).trim().toUpperCase();
          if (!/^TT-\d{4}-\d{4,}$/.test(code)) {
            setError('Mã lô có dạng TT-2611-0001. Kiểm tra lại mã trên tem.');
            return;
          }
          navigate(`/lo/${encodeURIComponent(code)}`);
        }}
      >
        <Field
          name="code"
          label="Mã lô hoa"
          hint="Ví dụ: TT-2611-0001. Không cần quét QR nếu bạn đã có mã."
          error={error ? [error] : undefined}
        >
          <input
            id="code"
            name="code"
            placeholder="TT-2611-0001"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={40}
            required
          />
        </Field>
        <Button>Tra cứu lô hoa</Button>
      </form>
      <p className={styles.tip}>Các bó hoa thuộc cùng một lứa dùng chung mã lô và nhật ký.</p>
    </div>
  );
}
export function TraceError({ error, retry }: { error: Error; retry: () => void }) {
  if (
    !(error instanceof ApiError) ||
    !['BATCH_NOT_FOUND', 'BATCH_NOT_PUBLISHED', 'BATCH_REVOKED'].includes(error.details.code)
  )
    return <ErrorState error={error} retry={retry} />;
  const title = {
    BATCH_NOT_FOUND: 'Không tìm thấy mã lô',
    BATCH_NOT_PUBLISHED: 'Lô hoa chưa được công bố',
    BATCH_REVOKED: 'Lô hoa đã bị thu hồi',
  }[error.details.code];
  return (
    <div className={styles.traceError} role="alert">
      <span aria-hidden="true">{error.details.code === 'BATCH_REVOKED' ? '!' : '⌕'}</span>
      <h1>{title}</h1>
      <p>{error.message}</p>
      <p>
        {error.details.code === 'BATCH_NOT_FOUND'
          ? 'Kiểm tra ký tự trên tem hoặc nhập lại mã.'
          : error.details.code === 'BATCH_NOT_PUBLISHED'
            ? 'Liên hệ nhà vườn để biết khi nào nhật ký được mở công khai.'
            : 'Nội dung của lô này không còn được công khai. Liên hệ Ban quản lý làng hoa để biết thêm.'}
      </p>
      <ActionLink to="/tra-cuu">Tra cứu mã khác</ActionLink>
      <Button tone="quiet" onClick={retry}>
        Kiểm tra lại
      </Button>
    </div>
  );
}
export function TracePage() {
  const { code = '' } = useParams();
  const query = useQuery({
    queryKey: ['trace', code],
    queryFn: ({ signal }) => getTrace(code, signal),
  });
  if (query.isPending) return <Loading label="Đang mở nhật ký lô hoa…" />;
  if (query.isError) return <TraceError error={query.error} retry={() => void query.refetch()} />;
  const trace = query.data;
  return (
    <>
      <nav className={common.breadcrumbs} aria-label="Đường dẫn">
        <Link to="/tra-cuu">Tra cứu lô hoa</Link>
        <span>/</span>
        <span>{trace.code}</span>
      </nav>
      <header className={styles.traceHero}>
        <div>
          <span className={styles.code}>{trace.code}</span>
          <h1>{trace.name}</h1>
          <p>{trace.product.name}</p>
          {trace.artisan.slug ? (
            <Link to={`/nha-vuon/${trace.artisan.slug}`}>{trace.artisan.name}</Link>
          ) : (
            <span>{trace.artisan.name}</span>
          )}
          <small>{trace.artisan.address}</small>
          <span className={styles.status}>
            {trace.status === 'closed'
              ? 'Đã đóng lô · Nhật ký được lưu giữ'
              : 'Đã công bố · Nhật ký đang được cập nhật'}
          </span>
        </div>
        <div className={styles.tracePhoto}>
          <Photo media={trace.product.image} alt={trace.product.name} large eager />
        </div>
      </header>
      <TraceContent trace={trace} />
      <div className={styles.endLinks}>
        {trace.product.slug && (
          <ActionLink to={`/hoa/${trace.product.slug}`} quiet>
            Xem sản phẩm hoa
          </ActionLink>
        )}
        <ActionLink to="/tra-cuu" quiet>
          Tra cứu lô khác
        </ActionLink>
      </div>
    </>
  );
}
export function BatchJournal({ code }: { code: string }) {
  const query = useQuery({
    queryKey: ['trace', code],
    queryFn: ({ signal }) => getTrace(code, signal),
  });
  if (query.isPending) return <Loading label="Đang tải nhật ký lô đã chọn…" />;
  if (query.isError) return <TraceError error={query.error} retry={() => void query.refetch()} />;
  return (
    <>
      <div className={common.notice}>
        {query.data.code} · {query.data.status === 'closed' ? 'Đã đóng lô' : 'Đã công bố'}{' '}
        <Link to={`/lo/${query.data.code}`}>Mở trang truy xuất</Link>
      </div>
      <TraceContent trace={query.data} compact />
    </>
  );
}
export function TraceContent({ trace, compact = false }: { trace: Trace; compact?: boolean }) {
  return (
    <div className={`${styles.content} ${compact ? styles.compact : ''}`}>
      <aside className={styles.facts}>
        <h2>Lứa hoa này</h2>
        <dl>
          <dt>Bắt đầu</dt>
          <dd>{date(trace.startDate)}</dd>
          {trace.expectedHarvestOn && (
            <>
              <dt>Dự kiến thu hoạch</dt>
              <dd>{date(trace.expectedHarvestOn)}</dd>
            </>
          )}
          {trace.variety && (
            <>
              <dt>Giống hoa</dt>
              <dd>{trace.variety}</dd>
            </>
          )}
          {trace.area && (
            <>
              <dt>Khu trồng</dt>
              <dd>{trace.area}</dd>
            </>
          )}
          {trace.expectedQty && (
            <>
              <dt>Sản lượng dự kiến</dt>
              <dd>
                {trace.expectedQty.toLocaleString('vi-VN')}{' '}
                {unitName[trace.expectedUnit ?? ''] ?? trace.expectedUnit}
              </dd>
            </>
          )}
        </dl>
        {trace.artisan.suspended && (
          <p className={styles.warning}>
            Nhà vườn hiện tạm ngưng hoạt động trên triển lãm. Nhật ký đã công bố vẫn được lưu để
            truy xuất.
          </p>
        )}
        <small>Cập nhật {date(trace.updatedAt)}</small>
        {trace.closedAt && <small>Đóng lô {date(trace.closedAt)}</small>}
      </aside>
      <div className={styles.journey}>
        <section className={styles.story}>
          <h2>Câu chuyện lứa hoa</h2>
          <p>{trace.story}</p>
        </section>
        <h2>Nhật ký từ ngày đầu tiên</h2>
        {trace.milestones.length ? (
          <ol className={styles.timeline}>
            {trace.milestones.map((m) => (
              <li key={m.id}>
                <time dateTime={m.doneOn}>{date(m.doneOn)}</time>
                <h3>{m.stage}</h3>
                {m.description && <p>{m.description}</p>}
                <div className={styles.milestonePhotos}>
                  {m.images.map((image) => (
                    <a
                      key={image.id}
                      href={image.large}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Mở ảnh ${m.stage} cỡ lớn`}
                    >
                      <Photo media={image} alt={`${m.stage}, ${date(m.doneOn)}`} />
                    </a>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <Empty title="Chưa có mốc nhật ký">Nhà vườn sẽ cập nhật công đoạn tại đây.</Empty>
        )}
        {trace.certificates.length > 0 && (
          <section className={styles.certificates}>
            <h2>Chứng nhận của nhà vườn</h2>
            {trace.certificates.map((c) => (
              <article key={c.id}>
                <h3>{c.name}</h3>
                <p>
                  {c.issuer} · Cấp {date(c.issuedOn)}
                </p>
                <small>
                  {c.verified ? 'BQL đã xác minh' : 'Nhà vườn cung cấp, chưa được BQL xác minh'}
                  {c.expired
                    ? ' · Đã hết hạn'
                    : c.expiresOn
                      ? ` · Hết hạn ${date(c.expiresOn)}`
                      : ''}
                </small>
              </article>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
