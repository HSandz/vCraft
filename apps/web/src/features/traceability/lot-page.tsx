import { BuyFromBatch } from '../retail/add-to-cart';
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useHeroHeader } from '../../lib/header-mode';
import { Link, useParams } from 'react-router';
import { getTrace, type Trace } from './api';
import { lotNameParts } from './lot-name';
import { TraceError } from './trace-error';
import { getArtisan } from '../artisans/api';
import { FactList } from '../../components/fact-list';
import { ActionLink, Button, Empty, ErrorState, Photo, StatusPill } from '../../components/ui';
import { LotStamp } from '../../components/design';
import { InkIllustration, type InkName } from '../../components/ornament';
import { date, unitName, decimal } from '../../lib/format';
import { isLotOngoing, lotLeadSentence, lotPhase, vnToday } from './lot-phase';
import { dayLabel, dayNumber } from './timeline';
import styles from './lot.module.css';
import { notify } from '../../lib/notify';

const LOT_STAGES: { key: string; label: string; ink: InkName }[] = [
  { key: 'soil', label: 'Làm đất & trồng', ink: 'seedling-tray' },
  { key: 'bud', label: 'Đóng nụ & thắp đèn', ink: 'lamp-post' },
  { key: 'bloom', label: 'Nở hoa', ink: 'chrysanthemum-8' },
  { key: 'cut', label: 'Cắt cành', ink: 'shears' },
  { key: 'pack', label: 'Đóng bó & rời vườn', ink: 'kraft-bunch' },
];

function resolveLotStageIndex(trace: Trace): number {
  if (trace.closedAt || trace.status === 'closed') return 4;
  const text = trace.milestones.map((m) => m.stage.toLocaleLowerCase('vi')).join(' ');
  if (/(bó|đóng gói|giao|rời vườn)/.test(text)) return 4;
  if (/(cắt|thu hoạch)/.test(text)) return 3;
  if (/(nở|rộ|bung cánh)/.test(text)) return 2;
  if (/(nụ|thắp đèn|chăm|tỉa|bón)/.test(text)) return 1;
  return 0;
}

export function TracePage() {
  const { code = '' } = useParams();
  const query = useQuery({
    queryKey: ['trace', code],
    queryFn: ({ signal }) => getTrace(code, signal),
  });
  // Trang lô có ảnh mở đầu toàn khổ: header trong suốt đè lên ảnh cho đến khi cuộn (TK-29). Giữ chế độ
  // này cả lúc đang tải (khung chờ nền tối) để nội dung không bị đẩy khi dữ liệu về.
  useHeroHeader(!query.isError);
  if (query.isPending)
    return (
      <div className={styles.loading} role="status" data-theme="dark">
        <div aria-hidden="true" />
        Đang mở nhật ký lô hoa…
      </div>
    );
  if (query.isError)
    return (
      <div className={styles.errorWrap}>
        <TraceError page error={query.error} retry={() => void query.refetch()} />
      </div>
    );
  return <LotContent key={query.data.code} trace={query.data} />;
}
function LotContent({ trace: t }: { trace: Trace }) {
  const name = lotNameParts(t.name);
  const [qrReady, setQrReady] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(() => t.milestones[0]?.id ?? null);
  const [rulerHeight, setRulerHeight] = useState<number>(112);
  const rulerRef = useRef<HTMLElement>(null);
  const stageIndex = resolveLotStageIndex(t);

  async function handleShare() {
    const url = window.location.href;
    const shareTitle = `${name.title} (${t.code}) · vBloom`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: shareTitle, url });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard?.writeText(url);
      notify.copied('liên kết nhật ký lô');
    } catch {
      notify.info('Chưa chép được liên kết', { description: url, duration: 10000 });
    }
  }
  const currentActiveId = t.milestones.some((m) => m.id === activeId)
    ? activeId
    : (t.milestones[0]?.id ?? null);
  const lastPhoto =
    [...t.milestones].reverse().find((m) => m.images.length)?.images[0] ?? t.product.image;

  useEffect(() => {
    const el = rulerRef.current;
    if (!el) return;
    const sync = () => setRulerHeight(Math.ceil(el.getBoundingClientRect().height));
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [t.code, t.milestones.length]);

  useEffect(() => {
    if (!t.milestones.length || typeof IntersectionObserver === 'undefined') return;
    const elements = t.milestones
      .map((m) => ({ id: m.id, el: document.getElementById(`moc-${m.id}`) }))
      .filter((item): item is { id: string; el: HTMLElement } => Boolean(item.el));
    if (!elements.length) return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-milestone-id');
          if (!id) continue;
          if (entry.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        if (visible.size > 0) {
          const firstVisible = elements.find((item) => visible.has(item.id));
          if (firstVisible) setActiveId(firstVisible.id);
        } else if (
          elements[0] &&
          elements[0].el.getBoundingClientRect().top > window.innerHeight * 0.55
        ) {
          setActiveId(elements[0].id);
        }
      },
      { rootMargin: '-88px 0px -45% 0px', threshold: [0, 0.25] },
    );
    for (const item of elements) observer.observe(item.el);
    const onScroll = () => {
      if (elements[0] && elements[0].el.getBoundingClientRect().top > window.innerHeight * 0.55) {
        setActiveId(elements[0].id);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [t.code, t.milestones]);

  return (
    <>
      <title>{`${name.title}${name.cycle ? `, ${name.cycle.toLocaleLowerCase('vi')}` : ''} · vBloom`}</title>
      <header className={styles.hero} data-theme="dark">
        <div
          className={styles.heroPhoto}
          data-portrait={lastPhoto && lastPhoto.height > lastPhoto.width}
          style={
            lastPhoto
              ? ({ '--cover-thumb': `url("${lastPhoto.thumb}")` } as CSSProperties)
              : undefined
          }
        >
          <Photo
            media={lastPhoto}
            alt={`Công đoạn gần nhất của ${name.title}`}
            large
            mobileMedium
            priority
            sizes="100vw"
          />
        </div>
        <div className={styles.heroInner}>
          <LotStamp code={t.code} startDate={t.startDate} artisan={t.artisan.name} size="lg" />
          <div>
            {name.cycle && <p className={styles.dateRange}>{name.cycle}</p>}
            <h1>{name.title}</h1>
            <p>{lotLeadSentence(t)}</p>
            <p className={styles.status}>{lotPhase(t)}</p>
            {t.artisan.suspended && (
              <p className={styles.warning}>
                Nhà vườn hiện tạm ngưng hoạt động trên triển lãm. Nhật ký đã công bố vẫn được lưu để
                truy xuất.
              </p>
            )}
            <div className={styles.scan}>
              <strong>
                {t.artisan.slug && !t.artisan.suspended ? (
                  <Link to={`/nha-vuon/${t.artisan.slug}`}>{t.artisan.name}</Link>
                ) : (
                  t.artisan.name
                )}
              </strong>
              {t.harvestedQty !== null && (
                <span>
                  Đã thu {t.harvestedQty.toLocaleString('vi-VN')}{' '}
                  {unitName[t.expectedUnit ?? ''] ?? t.expectedUnit}
                </span>
              )}
              <a href="#journal-title">Xem nhật ký</a>
            </div>
          </div>
        </div>
      </header>
      <div className={styles.wrap}>
        <section className={styles.stageSection} aria-label="Giai đoạn hiện tại của lứa hoa">
          <ul className={styles.stageBar}>
            {LOT_STAGES.map((stage, idx) => {
              const state = idx < stageIndex ? 'done' : idx === stageIndex ? 'current' : 'upcoming';
              return (
                <li key={stage.key} className={`${styles.stageItem} ${styles[`stage_${state}`]}`}>
                  <InkIllustration name={stage.ink} size={36} className={styles.stageInk} />
                  <span>{stage.label}</span>
                </li>
              );
            })}
          </ul>
        </section>
        <section className={styles.intro}>
          <div>
            <h2>Câu chuyện</h2>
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
            {name.spec && (
              <>
                <dt>Quy cách</dt>
                <dd>{name.spec}</dd>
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
            {t.harvestedQty !== null && (
              <>
                <dt>Sản lượng thực thu</dt>
                <dd>
                  {t.harvestedQty.toLocaleString('vi-VN')}{' '}
                  {unitName[t.expectedUnit ?? ''] ?? t.expectedUnit}
                </dd>
              </>
            )}
            {t.availableQty !== null && (
              <>
                <dt>Tồn khả dụng</dt>
                <dd>
                  Còn lại {t.availableQty.toLocaleString('vi-VN')}{' '}
                  {unitName[t.expectedUnit ?? ''] ?? t.expectedUnit}
                  {t.reservedQty > 0 ? ` (đã giữ ${t.reservedQty.toLocaleString('vi-VN')})` : ''}
                </dd>
              </>
            )}
            {t.milestones.length > 0 && (
              <>
                <dt>Mốc gần nhất</dt>
                <dd>{date(t.milestones.at(-1)!.doneOn)}</dd>
              </>
            )}
            {t.closedAt && (
              <>
                <dt>Đóng lô</dt>
                <dd>{date(t.closedAt)}</dd>
              </>
            )}
          </dl>
        </section>
        <section
          className={styles.journal}
          aria-labelledby="journal-title"
          style={{ '--ruler-h': `${rulerHeight}px` } as CSSProperties}
        >
          <h2 id="journal-title">Nhật ký từ ngày đầu tiên</h2>
          <DayRuler
            rulerRef={rulerRef}
            trace={t}
            activeId={currentActiveId}
            onSelect={setActiveId}
          />
          {t.milestones.length ? (
            <ol className={styles.chapters}>
              {t.milestones.map((m) => {
                const hasPhotos = m.images.length > 0;
                return (
                  <li key={m.id} id={`moc-${m.id}`} data-milestone-id={m.id} tabIndex={-1}>
                    <div className={styles.chapterDate}>
                      <p className={styles.day}>{dayLabel(dayNumber(t.startDate, m.doneOn))}</p>
                      <time dateTime={m.doneOn}>{date(m.doneOn)}</time>
                    </div>
                    <div className={`${styles.chapterBody} reveal`}>
                      <h3>{m.stage}</h3>
                      {m.description && <p>{m.description}</p>}
                      {hasPhotos && (
                        <div className={styles.chapterPhotos}>
                          <a
                            href={m.images[0]!.large}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Mở ảnh ${m.stage} cỡ lớn`}
                            className={styles.mainPhoto}
                          >
                            <Photo
                              media={m.images[0]}
                              alt={m.stage}
                              large
                              mobileMedium
                              ratio="3/2"
                            />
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
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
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
                  <div className={styles.certHead}>
                    <h3>{c.name}</h3>
                    <StatusPill
                      status={c.verified ? 'verified' : 'self'}
                      label={c.verified ? 'Đã xác minh bởi BQL' : 'Nhà vườn tự cung cấp'}
                      tone={c.verified ? 'success' : 'neutral'}
                    />
                  </div>
                  <FactList
                    min="8.5rem"
                    items={[
                      { label: 'Đơn vị cấp', value: c.issuer },
                      { label: 'Ngày cấp', value: date(c.issuedOn) },
                      {
                        label: 'Hết hạn',
                        value: c.expired
                          ? 'Đã hết hạn'
                          : c.expiresOn
                            ? date(c.expiresOn)
                            : 'Không ghi ngày hết hạn',
                      },
                    ]}
                  />
                  {!c.verified && (
                    <small className={styles.certNote}>Chưa được BQL xác minh.</small>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}
        <section className={styles.end}>
          <div>
            <h2>Tem lô và mã QR</h2>
            <p>Mã {t.code} mở lại đúng nhật ký này. Các sản phẩm cùng lô dùng chung mã và QR.</p>
            <div className={styles.actions}>
              <Button disabled={!qrReady} onClick={() => window.print()}>
                In tem lô
              </Button>
              <Button type="button" tone="secondary" onClick={() => void handleShare()}>
                Chia sẻ nhật ký
              </Button>
              {t.id && t.product.slug && (t.availableQty ?? 0) > 0 && (
                <BuyFromBatch
                  slug={t.product.slug}
                  batchId={t.id}
                  unit={t.expectedUnit ?? t.product.unit}
                />
              )}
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
function DayRuler({
  rulerRef,
  trace: t,
  activeId,
  onSelect,
}: {
  rulerRef: RefObject<HTMLElement | null>;
  trace: Trace;
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const today = vnToday();
  const ongoing = isLotOngoing(t);
  return (
    <nav ref={rulerRef} className={styles.ruler} aria-label="Thước ngày của lứa hoa">
      <div className={styles.rulerInner}>
        {t.milestones.map((m) => {
          const current = m.id === activeId;
          return (
            <a
              href={`#moc-${m.id}`}
              key={m.id}
              aria-current={current ? 'step' : undefined}
              onClick={(event) => {
                event.preventDefault();
                onSelect(m.id);
                const chapter = document.getElementById(`moc-${m.id}`);
                const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                chapter?.focus({ preventScroll: true });
                chapter?.scrollIntoView({
                  block: 'start',
                  behavior: reduced ? 'auto' : 'smooth',
                });
              }}
            >
              <span className={styles.rulerDay}>
                <span className={styles.rulerDot} aria-hidden="true" />
                <span>{dayLabel(dayNumber(t.startDate, m.doneOn))}</span>
              </span>
              <small>{m.stage}</small>
            </a>
          );
        })}
        {ongoing && (
          <>
            <span className={styles.today}>
              <span className={styles.rulerDay}>
                <span className={styles.todayDot} aria-hidden="true" />
                <span>Hôm nay</span>
              </span>
              <small>Ngày {Math.max(1, dayNumber(t.startDate, today))}</small>
            </span>
            <span className={styles.forecast}>
              <span className={styles.rulerDay}>
                <span className={styles.forecastDot} aria-hidden="true" />
                <span>Dự kiến thu</span>
              </span>
              <small>{date(t.expectedHarvestOn)}</small>
            </span>
          </>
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
          mobileMedium
          ratio="1/1"
        />
      </div>
      <div>
        <h2>Người trồng</h2>
        <h3>{t.artisan.name}</h3>
        <FactList
          layout="rows"
          className={styles.farmerFacts}
          items={[
            { label: 'Địa chỉ', value: t.artisan.address },
            {
              label: 'Đánh giá',
              value: t.artisan.reviewCount
                ? `★ ${decimal(Number(t.artisan.averageRating ?? 0))}`
                : null,
              hint: `${t.artisan.reviewCount} đánh giá đã xác minh`,
            },
            {
              label: 'Nối nghiệp',
              value: query.data?.generations ? `${query.data.generations} thế hệ giữ nghề` : null,
            },
          ]}
        />
        {query.isError && <ErrorState error={query.error} retry={() => void query.refetch()} />}
        {slug && (
          <ActionLink className={styles.farmerLink} tone="secondary" to={`/nha-vuon/${slug}`}>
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
