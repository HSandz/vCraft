import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { getTrace, type Trace } from './api';
import { TraceError } from './trace-error';
import { getArtisan } from '../artisans/api';
import { ActionLink, Button, Empty, ErrorState, Photo } from '../../components/ui';
import { LotStamp } from '../../components/design';
import { date, unitName } from '../../lib/format';
import { dayLabel, dayNumber } from './timeline';
import styles from './lot.module.css';

export function TracePage() {
  const { code = '' } = useParams();
  const query = useQuery({
    queryKey: ['trace', code],
    queryFn: ({ signal }) => getTrace(code, signal),
  });
  if (query.isPending)
    return (
      <div className={styles.loading} role="status">
        <div aria-hidden="true" />
        Đang mở nhật ký lô hoa…
      </div>
    );
  if (query.isError)
    return (
      <div className={styles.errorWrap}>
        <TraceError error={query.error} retry={() => void query.refetch()} />
      </div>
    );
  return <LotContent key={query.data.code} trace={query.data} />;
}
function LotContent({ trace: t }: { trace: Trace }) {
  const [qrReady, setQrReady] = useState(false);
  const lastPhoto =
    [...t.milestones].reverse().find((m) => m.images.length)?.images[0] ?? t.product.image;
  return (
    <>
      <header className={styles.hero} data-theme="dark">
        <div className={styles.heroPhoto}>
          <Photo media={lastPhoto} alt={`Công đoạn gần nhất của ${t.name}`} large priority />
        </div>
        <div className={styles.heroInner}>
          <LotStamp code={t.code} startDate={t.startDate} artisan={t.artisan.name} size="lg" />
          <div>
            <p className={styles.dateRange}>
              {date(t.startDate)}
              {t.expectedHarvestOn ? ` đến ${date(t.expectedHarvestOn)}` : ''}
            </p>
            <h1>{t.name}</h1>
            <p>Bạn đang theo dấu một lứa hoa của {t.artisan.name}.</p>
            <p className={styles.status}>
              {t.status === 'closed'
                ? 'Đã đóng lô, nhật ký được lưu giữ'
                : 'Đã công bố, nhật ký đang được cập nhật'}
            </p>
          </div>
        </div>
        {lastPhoto?.alt && /minh họa|\bAI\b/i.test(lastPhoto.alt) && (
          <p className={styles.disclaimer}>Ảnh minh họa AI</p>
        )}
      </header>
      <DayRuler trace={t} />
      <div className={styles.wrap}>
        {t.artisan.suspended && (
          <p className={styles.warning}>
            Nhà vườn hiện tạm ngưng hoạt động trên triển lãm. Nhật ký đã công bố vẫn được lưu để
            truy xuất.
          </p>
        )}
        <section className={styles.intro}>
          <div>
            <h2>Câu chuyện lứa hoa</h2>
            <p className={styles.story}>{t.story}</p>
          </div>
          <dl>
            <dt>Bắt đầu</dt>
            <dd>{date(t.startDate)}</dd>
            {t.expectedHarvestOn && (
              <>
                <dt>Dự kiến thu hoạch</dt>
                <dd>{date(t.expectedHarvestOn)}</dd>
              </>
            )}
            {t.variety && (
              <>
                <dt>Giống hoa</dt>
                <dd>{t.variety}</dd>
              </>
            )}
            {t.area && (
              <>
                <dt>Khu trồng</dt>
                <dd>{t.area}</dd>
              </>
            )}
            {t.expectedQty && (
              <>
                <dt>Sản lượng dự kiến</dt>
                <dd>
                  {t.expectedQty.toLocaleString('vi-VN')}{' '}
                  {unitName[t.expectedUnit ?? ''] ?? t.expectedUnit}
                </dd>
              </>
            )}
            <dt>Cập nhật gần nhất</dt>
            <dd>{date(t.updatedAt)}</dd>
            {t.closedAt && (
              <>
                <dt>Đóng lô</dt>
                <dd>{date(t.closedAt)}</dd>
              </>
            )}
          </dl>
        </section>
        <section className={styles.journal} aria-labelledby="journal-title">
          <h2 id="journal-title">Nhật ký từ ngày đầu tiên</h2>
          {t.milestones.length ? (
            <ol className={styles.chapters}>
              {t.milestones.map((m) => (
                <li key={m.id} id={`moc-${m.id}`} tabIndex={-1}>
                  <div className={styles.chapterPhotos}>
                    {m.images.length ? (
                      <>
                        <a
                          href={m.images[0]!.large}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Mở ảnh ${m.stage} cỡ lớn`}
                          className={styles.mainPhoto}
                        >
                          <Photo media={m.images[0]} alt={m.stage} large ratio="3/2" />
                        </a>
                        {m.images.length > 1 && (
                          <div className={styles.extraPhotos}>
                            {m.images.slice(1).map((image) => (
                              <a
                                href={image.large}
                                target="_blank"
                                rel="noreferrer"
                                key={image.id}
                                aria-label={`Mở ảnh bổ sung ${m.stage} cỡ lớn`}
                              >
                                <Photo media={image} alt={m.stage} />
                              </a>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <Photo alt={m.stage} />
                    )}
                  </div>
                  <div className={styles.chapterCopy}>
                    <p className={styles.day}>{dayLabel(dayNumber(t.startDate, m.doneOn))}</p>
                    <time dateTime={m.doneOn}>{date(m.doneOn)}</time>
                    <h3>{m.stage}</h3>
                    {m.description && <p>{m.description}</p>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <Empty title="Chưa có mốc nhật ký">Nhà vườn sẽ cập nhật công đoạn tại đây.</Empty>
          )}
        </section>
        <Farmer trace={t} />
        {t.certificates.length > 0 && (
          <section className={styles.certificates}>
            <h2>Chứng nhận của nhà vườn</h2>
            <div>
              {t.certificates.map((c) => (
                <article key={c.id}>
                  <h3>{c.name}</h3>
                  <p>
                    {c.issuer}, cấp ngày {date(c.issuedOn)}
                  </p>
                  <p>
                    {c.verified ? 'BQL đã xác minh' : 'Nhà vườn cung cấp, chưa được BQL xác minh'}
                  </p>
                  <small>
                    {c.expired
                      ? 'Đã hết hạn'
                      : c.expiresOn
                        ? `Hết hạn ${date(c.expiresOn)}`
                        : 'Không ghi ngày hết hạn'}
                  </small>
                </article>
              ))}
            </div>
          </section>
        )}
        <section className={styles.end}>
          <div>
            <h2>Giữ lại câu chuyện lứa hoa</h2>
            <p>Mã {t.code} mở lại đúng nhật ký này. Các sản phẩm cùng lô dùng chung mã và QR.</p>
            <div className={styles.actions}>
              <Button disabled={!qrReady} onClick={() => window.print()}>
                In tem lô
              </Button>
              {t.product.slug && (
                <ActionLink to={`/hoa/${t.product.slug}`} quiet>
                  Xem sản phẩm hoa
                </ActionLink>
              )}
              <Link to="/tra-cuu">Tra cứu lô khác</Link>
            </div>
          </div>
          <div className={styles.printLabel}>
            <LotStamp code={t.code} startDate={t.startDate} artisan={t.artisan.name} size="print" />
            <PrintQR code={t.code} onReady={setQrReady} />
          </div>
        </section>
      </div>
    </>
  );
}
function DayRuler({ trace: t }: { trace: Trace }) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );
  const ongoing =
    t.status === 'published' &&
    t.expectedHarvestOn &&
    today >= t.startDate &&
    today <= t.expectedHarvestOn;
  const start = Math.min(1, ...t.milestones.map((m) => dayNumber(t.startDate, m.doneOn)));
  const end = Math.max(
    1,
    ...t.milestones.map((m) => dayNumber(t.startDate, m.doneOn)),
    t.expectedHarvestOn ? dayNumber(t.startDate, t.expectedHarvestOn) : 1,
  );
  const percent = Math.min(
    100,
    Math.max(0, ((dayNumber(t.startDate, today) - start) / Math.max(1, end - start)) * 100),
  );
  return (
    <nav className={styles.ruler} aria-label="Thước ngày của lứa hoa">
      <div className={styles.rulerInner}>
        <div
          className={styles.rulerTrack}
          style={{ '--today': `${percent}%` } as React.CSSProperties}
          data-ongoing={ongoing || undefined}
          aria-hidden="true"
        />
        {t.milestones.map((m) => (
          <a
            href={`#moc-${m.id}`}
            key={m.id}
            onClick={(event) => {
              event.preventDefault();
              const chapter = document.getElementById(`moc-${m.id}`);
              chapter?.focus({ preventScroll: true });
              chapter?.scrollIntoView({ block: 'start' });
            }}
          >
            <span aria-hidden="true">●</span>
            {dayLabel(dayNumber(t.startDate, m.doneOn))}
            <small>{m.stage}</small>
          </a>
        ))}
        {ongoing && (
          <span className={styles.today}>
            Hôm nay, ngày {dayNumber(t.startDate, today)}
            <small>Dự kiến thu {date(t.expectedHarvestOn)}</small>
          </span>
        )}
      </div>
    </nav>
  );
}
function Farmer({ trace: t }: { trace: Trace }) {
  const slug = t.artisan.slug;
  const query = useQuery({
    queryKey: ['artisan', slug],
    queryFn: ({ signal }) => getArtisan(slug!, signal),
    enabled: Boolean(slug),
  });
  return (
    <section className={styles.farmer}>
      <div className={styles.farmerPhoto}>
        <Photo
          media={query.data?.avatar}
          alt={`Người chăm lứa hoa tại ${t.artisan.name}`}
          large
          ratio="4/5"
        />
      </div>
      <div>
        <h2>Người trồng lứa hoa này</h2>
        <h3>{t.artisan.name}</h3>
        <p>{t.artisan.address}</p>
        {query.data?.generations && <p>{query.data.generations} thế hệ giữ nghề</p>}
        {query.isError && <ErrorState error={query.error} retry={() => void query.refetch()} />}
        {slug && (
          <ActionLink to={`/nha-vuon/${slug}`} quiet>
            Ghé thăm nhà vườn
          </ActionLink>
        )}
      </div>
    </section>
  );
}
function PrintQR({ code, onReady }: { code: string; onReady: (ready: boolean) => void }) {
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    void import('qrcode')
      .then(async (module) => {
        if (active && canvas.current)
          await module.toCanvas(
            canvas.current,
            new URL(`/lo/${encodeURIComponent(code)}`, window.location.origin).href,
            { width: 144, margin: 4, errorCorrectionLevel: 'M' },
          );
        if (active) onReady(true);
      })
      .catch(() => {
        if (active) {
          setFailed(true);
          onReady(false);
        }
      });
    return () => {
      active = false;
    };
  }, [code, onReady]);
  if (failed) return <p role="alert">QR chưa tải được. Tải lại trang trước khi in tem.</p>;
  return (
    <canvas
      width={144}
      height={144}
      ref={canvas}
      role="img"
      aria-label={`Mã QR mở nhật ký lô ${code}`}
      className={styles.qr}
    />
  );
}
