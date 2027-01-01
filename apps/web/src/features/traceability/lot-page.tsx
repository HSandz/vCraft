import { BuyFromBatch, retailPriceOf } from '../retail/add-to-cart';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { useHeroHeader } from '../../lib/header-mode';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../lib/api';
import { getTrace, type Trace } from './api';
import { lotSaleIssue } from './lot-sale';
import { lotNameParts } from './lot-name';
import { TraceError } from './trace-error';
import { getArtisan } from '../artisans/api';
import { productQuery } from '../catalog/api';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import { ActionLink, Button, Empty, ErrorState, Photo, StatusPill } from '../../components/ui';
import { LotStamp } from '../../components/design';
import { date, decimal, money, unitName } from '../../lib/format';
import {
  isLotOngoing,
  isPublicLotCode,
  lotDaySummary,
  lotLatestStage,
  lotLeadSentence,
  lotPhaseLabel,
  vnToday,
} from './lot-phase';
import { resolveHeroPhoto } from './lot-hero';
import { dayLabel, dayNumber } from './timeline';
import styles from './lot.module.css';
import { notify } from '../../lib/notify';

function firstSentence(text: string): string {
  const clean = text.trim();
  if (!clean) return '';
  const match = clean.match(/^.+?[.!?…](?=\s|$)/u);
  return match ? match[0] : clean;
}

export function TracePage() {
  const { code = '' } = useParams();
  const query = useQuery({
    queryKey: ['trace', code],
    queryFn: ({ signal }) => getTrace(code, signal),
  });
  // Bìa chia đôi trên nền giấy dùng header đặc để chữ điều hướng và liên kết trên nền sáng luôn rõ.
  useHeroHeader(false);
  if (query.isPending)
    return (
      <div className={styles.loading} role="status">
        <div className={styles.loadingGrid} aria-hidden="true">
          <div className={styles.loadingMedia} />
          <div className={styles.loadingInfo} />
        </div>
        <p>Đang mở nhật ký lô hoa…</p>
      </div>
    );
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.details.code === 'BATCH_REVOKED') {
      const normalizedCode = code.trim().toUpperCase();
      return (
        <div className={styles.errorWrap}>
          <div className={styles.traceError} role="alert" data-theme="dark">
            <title>Lô hoa đã bị thu hồi · vBloom</title>
            <LotStamp size="lg" crossed />
            <h1>Lô hoa đã bị thu hồi</h1>
            {isPublicLotCode(normalizedCode) && (
              <p className={styles.revokedCode}>
                Mã đã tra cứu: <strong>{normalizedCode}</strong>
              </p>
            )}
            <p>{query.error.message}</p>
            <ActionLink to="/tra-cuu">Tra cứu mã khác</ActionLink>
          </div>
        </div>
      );
    }
    return (
      <div className={styles.errorWrap}>
        <TraceError page error={query.error} retry={() => void query.refetch()} />
      </div>
    );
  }
  return <LotContent key={query.data.code} trace={query.data} />;
}

function LotContent({ trace: t }: { trace: Trace }) {
  const name = lotNameParts(t.name);
  const [qrReady, setQrReady] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(() => t.milestones[0]?.id ?? null);
  const [rulerHeight, setRulerHeight] = useState<number>(112);
  const rulerRef = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const milestoneBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const defaultSelectedId =
    [...t.milestones].reverse().find((m) => m.images.length)?.id ?? t.milestones.at(-1)?.id ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(defaultSelectedId);

  const selectedMilestone =
    t.milestones.find((m) => m.id === selectedId) ??
    t.milestones.find((m) => m.id === defaultSelectedId) ??
    null;

  const heroMedia = resolveHeroPhoto({
    title: name.title,
    milestones: t.milestones,
    selectedMilestone,
    product: t.product,
  });
  const heroPhoto = heroMedia.photo;
  // object-fit: cover cắt hai bên của ảnh ngang. Tính cả bề rộng cần có để phủ
  // chiều cao tối đa 760 px trên máy tính khi trình duyệt chọn nguồn từ srcset.
  const coverWidth = heroPhoto?.height ? Math.ceil((760 * heroPhoto.width) / heroPhoto.height) : 0;
  const selectedIsTextOnly = Boolean(selectedMilestone && selectedMilestone.images.length === 0);

  const dayInfo = lotDaySummary(t);
  const ongoing = isLotOngoing(t);
  const phaseLabel = lotPhaseLabel(t);
  const latestStage = lotLatestStage(t.milestones, t.startDate);
  const qtyUnit =
    unitName[t.expectedUnit ?? ''] ?? t.expectedUnit ?? unitName[t.product.unit] ?? t.product.unit;

  const relatedProduct = useQuery({
    ...productQuery(t.product.slug ?? ''),
    enabled: Boolean(t.product.slug),
  });
  const [chosenVariant, setChosenVariant] = useState<string>();
  const product = relatedProduct.data;
  const unit = t.expectedUnit ?? t.product.unit;
  const variants = product
    ? (product.variants ?? []).filter((v) => v.unit === unit && retailPriceOf(product, v) !== null)
    : [];
  const selected =
    variants.find((v) => v.id === chosenVariant) ??
    variants.find((v) => v.stockQty > 0) ??
    variants[0];
  const productPrice = selected && product ? retailPriceOf(product, selected) : null;
  const issue = lotSaleIssue(t);
  const hasRetailPurchase =
    !issue && !!selected && !!product && (product.retailAvailable ?? product.canTransact) !== false;
  const harvest =
    t.harvestedQty !== null && t.harvestedQty > 0
      ? 'Đã thu hoạch'
      : t.expectedHarvestOn
        ? 'Dự kiến thu ' + date(t.expectedHarvestOn)
        : null;

  // Khi lô có nhiều hơn 4 mốc, cuộn ngang thanh mốc tới mốc đang chọn mà không cuộn trang.
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip || t.milestones.length <= 4) return;
    strip.scrollLeft = strip.scrollWidth;
  }, [t.code, t.milestones.length]);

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

  const onMilestoneKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % t.milestones.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + t.milestones.length) % t.milestones.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = t.milestones.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = t.milestones[nextIndex];
    if (!next) return;
    setSelectedId(next.id);
    milestoneBtnRefs.current[nextIndex]?.focus();
  };

  const captionQuote =
    selectedMilestone?.description?.trim() ||
    selectedMilestone?.stage ||
    firstSentence(t.story) ||
    name.title;

  const captionMetaParts = [
    selectedMilestone
      ? `${dayLabel(dayNumber(t.startDate, selectedMilestone.doneOn))} · ${selectedMilestone.stage}${
          selectedIsTextOnly
            ? heroMedia.photoMilestoneStage
              ? ` (mốc chữ · ảnh mốc ${heroMedia.photoMilestoneStage})`
              : ' (mốc chữ)'
            : ''
        }`
      : null,
    t.area,
    t.artisan.name,
  ].filter(Boolean);

  return (
    <>
      <title>{`${name.title}${name.cycle ? `, ${name.cycle.toLocaleLowerCase('vi')}` : ''} · vBloom`}</title>
      <header className={styles.hero}>
        <div className={styles.heroMedia} data-theme="dark">
          <div
            key={heroPhoto?.id ?? 'cover'}
            className={styles.heroPhoto}
            data-portrait={heroPhoto && heroPhoto.height > heroPhoto.width}
            style={
              heroPhoto
                ? ({ '--cover-thumb': `url("${heroPhoto.thumb}")` } as CSSProperties)
                : undefined
            }
          >
            <Photo
              media={heroPhoto}
              alt={heroMedia.alt}
              large
              mobileMedium
              priority
              sizes={`(min-width: 1024px) max(52vw, ${coverWidth}px), 100vw`}
            />
          </div>

          <div className={styles.mediaOverlay}>
            <div className={styles.mediaTop}>
              <div className={styles.dayBadge} aria-label={dayInfo.ariaLabel}>
                <span className={styles.dayEyebrow}>{dayInfo.eyebrow}</span>
                <div className={styles.dayFigureRow}>
                  <span
                    className={styles.dayFigure}
                    data-kind={dayInfo.days === null && !dayInfo.unit ? 'text' : 'number'}
                  >
                    {dayInfo.value}
                  </span>
                  {dayInfo.unit && <span className={styles.dayUnit}>{dayInfo.unit}</span>}
                </div>
              </div>
              <div className={styles.heroStamp}>
                <LotStamp
                  code={t.code}
                  startDate={t.startDate}
                  artisan={t.artisan.name}
                  size="lg"
                />
              </div>
            </div>

            <div className={styles.mediaCaption} aria-live="polite">
              <div key={selectedMilestone?.id ?? 'caption'} className={styles.mediaCaptionInner}>
                <p className={styles.mediaQuote}>“{captionQuote}”</p>
                <p className={styles.mediaMeta}>{captionMetaParts.join(' / ')}</p>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.heroInfo}>
          <div className={styles.heroMain}>
            <div className={styles.heroTopRow}>
              <p className={styles.eyebrow}>
                <span>Nhật ký lô</span>
                <span aria-hidden="true">·</span>
                <span className={styles.codeLabel}>{t.code}</span>
                {name.cycle && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={styles.cycleText}>{name.cycle}</span>
                  </>
                )}
              </p>
              <a href="#journal-title" className={styles.jumpLink}>
                Xem nhật ký
                <Icon name="arrowRight" />
              </a>
            </div>

            <h1 className={styles.heroTitle}>{name.title}</h1>

            <div className={styles.farmRow}>
              <div className={styles.farmIdentity}>
                {t.artisan.slug && !t.artisan.suspended ? (
                  <Link to={`/nha-vuon/${t.artisan.slug}`} className={styles.farmLink}>
                    {t.artisan.name}
                  </Link>
                ) : (
                  <span className={styles.farmName}>{t.artisan.name}</span>
                )}
                {!t.artisan.suspended && (
                  <span className={styles.verifiedIcon} aria-hidden="true">
                    <Icon name="checkCircle" />
                  </span>
                )}
              </div>
              {t.area && <span className={styles.farmDetail}>· {t.area}</span>}
              {!t.area && name.spec && <span className={styles.farmDetail}>· {name.spec}</span>}
            </div>

            <p className={styles.lead}>{lotLeadSentence(t)}</p>

            {t.artisan.suspended && (
              <p className={styles.warning} role="alert">
                Nhà vườn hiện tạm ngưng hoạt động trên triển lãm. Nhật ký đã công bố vẫn được lưu để
                truy xuất.
              </p>
            )}

            <div className={styles.milestonesBlock}>
              <div className={styles.milestonesHead}>
                <span>Từ {date(t.startDate)}</span>
                <span>{t.milestones.length} mốc đã ghi</span>
              </div>

              {t.milestones.length > 0 ? (
                <div
                  ref={stripRef}
                  className={styles.milestoneStrip}
                  data-count={t.milestones.length}
                  role="group"
                  aria-label="Chọn mốc nhật ký để xem ảnh và ghi chú"
                >
                  {t.milestones.map((m, idx) => {
                    const isSelected = selectedMilestone?.id === m.id;
                    const dayText = dayLabel(dayNumber(t.startDate, m.doneOn));
                    return (
                      <button
                        key={m.id}
                        ref={(node) => {
                          milestoneBtnRefs.current[idx] = node;
                        }}
                        type="button"
                        aria-pressed={isSelected}
                        data-selected={isSelected || undefined}
                        className={styles.milestoneBtn}
                        onClick={() => setSelectedId(m.id)}
                        onKeyDown={(event) => onMilestoneKeyDown(event, idx)}
                      >
                        <span className={styles.milestoneThumb}>
                          {m.images[0] ? (
                            <Photo media={m.images[0]} alt="" ratio="3/2" sizes="160px" />
                          ) : (
                            <span className={styles.milestoneTextTile} aria-hidden="true">
                              <Icon name="sprout" />
                              <span>{date(m.doneOn)}</span>
                            </span>
                          )}
                        </span>
                        <span className={styles.milestoneDay}>{dayText}</span>
                        <span className={styles.milestoneStage}>{m.stage}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className={styles.noMilestones}>Chưa có mốc nhật ký được ghi cho lứa này.</p>
              )}

              <div className={styles.phaseRow}>
                <p className={styles.phaseText}>
                  {phaseLabel}
                  {t.harvestedQty !== null &&
                    ` · Đã thu ${t.harvestedQty.toLocaleString('vi-VN')} ${qtyUnit}`}
                </p>
                {latestStage ? (
                  <p className={styles.phaseDate}>
                    Ghi nhận gần nhất: <strong>{latestStage.stage}</strong> (
                    {date(latestStage.doneOn)})
                  </p>
                ) : ongoing && t.expectedHarvestOn ? (
                  <p className={styles.phaseDate}>
                    Dự kiến thu <strong>{date(t.expectedHarvestOn)}</strong>
                  </p>
                ) : t.closedAt ? (
                  <p className={styles.phaseDate}>
                    Đóng lô <strong>{date(t.closedAt)}</strong>
                  </p>
                ) : (
                  <p className={styles.phaseDate}>
                    Cập nhật <strong>{date(t.updatedAt)}</strong>
                  </p>
                )}
              </div>
            </div>
          </div>

          {t.product.slug && (
            <div className={styles.productFoot}>
              <div className={styles.productSummary}>
                {t.product.image && (
                  <div className={styles.productThumb}>
                    <Photo media={t.product.image} alt="" ratio="1/1" sizes="64px" />
                  </div>
                )}
                <div className={styles.productMeta}>
                  <p className={styles.productHint}>
                    Sản phẩm liên quan{name.spec ? ` · ${name.spec}` : ''}
                  </p>
                  <p className={styles.productValue}>
                    {hasRetailPurchase && productPrice !== null
                      ? `${money(productPrice)} / ${qtyUnit} · ${selected?.label}`
                      : t.product.name}
                  </p>
                </div>
              </div>
              {hasRetailPurchase && (
                <a className={styles.productBtn} href="#mua-tu-lo">
                  Mua từ lô này
                </a>
              )}
              <Link
                to={`/hoa/${t.product.slug}`}
                className={hasRetailPurchase ? styles.endProductLink : styles.productBtn}
              >
                Xem sản phẩm
                <Icon name="arrowRight" />
              </Link>
              {(issue || hasRetailPurchase) && (
                <p className={styles.lotSaleHint}>
                  {issue ??
                    [harvest, 'Dự kiến giao ' + date(t.deliveryOn)].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          )}
        </div>
      </header>

      <div className={styles.wrap}>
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
                  {t.expectedQty.toLocaleString('vi-VN')} {qtyUnit}
                </dd>
              </>
            )}
            {t.harvestedQty !== null && (
              <>
                <dt>Sản lượng thực thu</dt>
                <dd>
                  {t.harvestedQty.toLocaleString('vi-VN')} {qtyUnit}
                </dd>
              </>
            )}
            {t.availableQty !== null && (
              <>
                <dt>Tồn khả dụng</dt>
                <dd>
                  Chưa phân bổ {t.availableQty.toLocaleString('vi-VN')} {qtyUnit}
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
        <section className={styles.end} aria-labelledby="lot-qr-heading">
          <div className={styles.endQrBlock}>
            <div className={styles.endQrCopy}>
              <h2 id="lot-qr-heading">Tem lô và mã QR</h2>
              <p>
                Mã <strong>{t.code}</strong> mở lại đúng nhật ký này. Các sản phẩm cùng lô dùng
                chung mã và QR.
              </p>
              <div className={styles.qrTools}>
                <Button
                  type="button"
                  tone="secondary"
                  disabled={!qrReady}
                  onClick={() => window.print()}
                >
                  <Icon name="stamp" />
                  In tem lô
                </Button>
                <Button type="button" tone="quiet" onClick={() => void handleShare()}>
                  Chia sẻ nhật ký
                </Button>
                <Link className={styles.traceOtherLink} to="/tra-cuu">
                  Tra cứu lô khác
                </Link>
              </div>
            </div>
            <div className={styles.printLabel}>
              <LotStamp
                code={t.code}
                startDate={t.startDate}
                artisan={t.artisan.name}
                size="print"
              />
              <PrintQR code={t.code} onReady={setQrReady} />
            </div>
          </div>

          {hasRetailPurchase && t.id && t.product.slug && product && selected ? (
            <div
              id="mua-tu-lo"
              tabIndex={-1}
              className={styles.endBuyBlock}
              aria-labelledby="lot-buy-heading"
            >
              <div className={styles.endBuyHead}>
                {t.product.image && (
                  <div className={styles.endBuyThumb}>
                    <Photo media={t.product.image} alt="" ratio="1/1" sizes="64px" />
                  </div>
                )}
                <div className={styles.endBuyMeta}>
                  <h3 id="lot-buy-heading">Mua hoa từ lứa này</h3>
                  <p>
                    <strong>{t.code}</strong>
                    {harvest ? ' · ' + harvest : ''}
                  </p>
                  <p>{t.cutoffHint}</p>
                </div>
                <Link className={styles.endProductLink} to={`/hoa/${t.product.slug}`}>
                  Xem sản phẩm
                  <Icon name="arrowRight" />
                </Link>
              </div>
              <div className={styles.endBuyForm}>
                <BuyFromBatch
                  product={product}
                  batchId={t.id}
                  batchAvailable={t.availableQty ?? 0}
                  variant={selected}
                  variants={variants}
                  onSelect={setChosenVariant}
                />
              </div>
            </div>
          ) : (
            t.product.slug && (
              <div className={styles.endProductStrip}>
                <div className={styles.endBuyMeta}>
                  <h3>{t.product.name}</h3>
                  <p>
                    {issue ??
                      (relatedProduct.isPending
                        ? 'Đang tải quy cách bán lẻ…'
                        : 'Xem thêm quy cách bán lẻ hoặc yêu cầu báo giá sỉ tại trang sản phẩm.')}
                  </p>
                </div>
                {relatedProduct.isError && (
                  <Button type="button" onClick={() => void relatedProduct.refetch()}>
                    Thử tải lại quy cách
                  </Button>
                )}
                <ActionLink to={`/hoa/${t.product.slug}`} tone="secondary">
                  Xem sản phẩm hoa
                </ActionLink>
              </div>
            )
          )}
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
  const started = t.startDate.slice(0, 10) <= today;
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
              <small>{started ? dayLabel(dayNumber(t.startDate, today)) : 'Chưa bắt đầu'}</small>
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
