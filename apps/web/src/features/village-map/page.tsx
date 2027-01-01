import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import { MapCanvas } from './map-canvas';
import { Icon } from '../../components/icons';
import { InkIllustration } from '../../components/ornament';
import { fold } from '../../lib/text';
import { useMinWidth } from '../../lib/media-query';
import { Select, Switch, SearchField } from '../../components/controls';
import { Button, ErrorState, Loading, Photo, Segmented, StatusDot } from '../../components/ui';
import { date, money } from '../../lib/format';
import { getCategories } from '../catalog/api';
import { useFilters } from '../catalog/components';
import {
  activityNames,
  getLandmarks,
  getPins,
  googleMapsDirectionsUrl,
  type Landmark,
  type Pin,
} from './api';
import { LandmarkList } from './landmarks';
import styles from './map.module.css';

const legend = {
  open: 'Đang mở',
  closed: 'Đã đóng',
  paused: 'Tạm ngưng',
  none: 'Không đón khách',
} as const;

const views = [
  { value: 'map', label: 'Bản đồ' },
  { value: 'list', label: 'Danh sách' },
];

type SelectionOrigin =
  | { kind: 'element'; element: HTMLElement }
  | { kind: 'pin'; slug: string }
  | { kind: 'landmark'; id: string };

export function MapPage() {
  const { state } = useLocation();
  const fromList = (state as { gardenList?: { view: string; top: number; slug?: string } } | null)
    ?.gardenList;
  const [view, setView] = useState('map');
  const [panelOpen, setPanelOpen] = useState(true);
  const [preview, setPreview] = useState<Pin | Landmark | null>(null);
  const [filters, setFilters] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const filterPanel = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number | null>(null);
  const previousView = useRef(fromList?.view ?? 'map');
  const origin = useRef<SelectionOrigin | null>(null);
  const savedScrollTop = useRef(fromList?.top ?? 0);
  const pendingDetailFocus = useRef<string | null>(null);
  const pendingRestore = useRef<{
    origin: SelectionOrigin | null;
    scrollTop: number;
    targetView: string;
  } | null>(null);
  const detailCloseRef = useRef<HTMLButtonElement>(null);
  const focusMarkerRef = useRef<((kind: 'pin' | 'landmark', id: string) => void) | null>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const { params, setParams } = useFilters();
  const category = params.get('phan-loai') ?? '';
  const month = params.get('thang') ?? '';
  const wide = useMinWidth(1024);
  const gardenName = params.get('tim') ?? '';
  const search = fold(gardenName);
  const openOnly = params.get('dang-mo') === '1';
  const workshopOnly = params.get('workshop') === '1';
  const showLandmarks = params.get('diem-chung') !== '0';
  const selectedSlug = params.get('vuon');
  const selectedLandmarkId = params.get('diem');

  const query = useQuery({
    queryKey: ['map', category, month],
    queryFn: ({ signal }) => getPins(category, signal, month),
    refetchInterval: 60_000,
  });
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const landmarkQuery = useQuery({
    queryKey: ['map-landmarks'],
    queryFn: ({ signal }) => getLandmarks(signal),
    refetchInterval: 60_000,
  });

  const landmarks = useMemo(
    () => (showLandmarks ? (landmarkQuery.data?.items ?? []) : []),
    [showLandmarks, landmarkQuery.data],
  );

  const items = useMemo(
    () =>
      query.data?.items.filter((pin) => {
        if (search && !fold(pin.name).includes(search)) return false;
        if (openOnly && pin.visit.state !== 'open') return false;
        if (
          workshopOnly &&
          (pin.experiences?.length ?? 0) === 0 &&
          !pin.activities.includes('hoc-bo-cam-hoa')
        ) {
          return false;
        }
        return true;
      }) ?? [],
    [query.data, openOnly, workshopOnly, search],
  );

  const selectedPin = useMemo(
    () => items.find((item) => item.slug === selectedSlug) ?? null,
    [items, selectedSlug],
  );

  const landmark = landmarks.find((point) => point.id === selectedLandmarkId);
  const detail = !!selectedPin;
  const filterCount = Number(!!category) + Number(!!month) + Number(workshopOnly);
  const openCount = items.filter((item) => item.visit.state === 'open').length;

  function previewLocation(point: Pin | Landmark | null) {
    if (point && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    setPreview(point);
    setHover(point && 'slug' in point ? point.slug : null);
  }
  function change(key: string, value: string) {
    setPreview(null);
    const next = new URLSearchParams(params);
    for (const param of ['vuon', 'diem', 'trang']) next.delete(param);
    if (key !== 'diem' && key !== 'vuon') {
      origin.current = null;
      pendingDetailFocus.current = null;
      pendingRestore.current = null;
      if (scroll.current) scroll.current.scrollTop = 0;
    }
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'phan-loai') next.delete('loai');
    if (next.toString() !== params.toString())
      setParams(next, {
        flushSync: true,
        preventScrollReset: true,
        replace: key === 'tim',
        state:
          (key === 'vuon' || key === 'diem') && value
            ? {
                gardenList: {
                  view: previousView.current,
                  top: savedScrollTop.current,
                  slug: key === 'vuon' && origin.current?.kind === 'element' ? value : undefined,
                },
              }
            : null,
      });
  }
  function close() {
    const savedButton =
      fromList?.slug && fromList.slug === selectedSlug
        ? Array.from(
            listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-garden]') ?? [],
          ).find((button) => button.dataset.garden === selectedSlug)
        : undefined;
    const fallbackOrigin: SelectionOrigin | null = savedButton
      ? { kind: 'element', element: savedButton }
      : selectedSlug
        ? { kind: 'pin', slug: selectedSlug }
        : selectedLandmarkId
          ? { kind: 'landmark', id: selectedLandmarkId }
          : null;
    pendingDetailFocus.current = null;
    pendingRestore.current = {
      origin: origin.current ?? fallbackOrigin,
      scrollTop: savedScrollTop.current,
      targetView: previousView.current,
    };
    origin.current = null;
    change('vuon', '');
    setView(previousView.current);
    setHover(null);
  }
  function choose(key: 'diem' | 'vuon', value: string, source?: SelectionOrigin) {
    if (!detail && !landmark) {
      savedScrollTop.current = scroll.current?.scrollTop ?? 0;
      previousView.current = view;
      origin.current =
        source ??
        (document.activeElement instanceof HTMLElement && document.activeElement !== document.body
          ? { kind: 'element', element: document.activeElement }
          : key === 'vuon'
            ? { kind: 'pin', slug: value }
            : { kind: 'landmark', id: value });
    } else if (source) {
      origin.current = source;
      if (source.kind === 'pin' || source.kind === 'landmark') {
        previousView.current = 'map';
      }
    }
    pendingRestore.current = null;
    pendingDetailFocus.current = key === 'vuon' ? value : null;
    setHover(null);
    setFilters(false);
    setPanelOpen(true);
    setView('map');
    change(key, value);
  }
  useEffect(() => {
    if (!selectedPin || !panelOpen || view !== 'map') return;
    if (pendingDetailFocus.current !== selectedPin.slug) return;
    pendingDetailFocus.current = null;
    detailCloseRef.current?.focus({ preventScroll: true });
  }, [selectedPin, panelOpen, view]);
  useEffect(() => {
    if (selectedSlug || selectedLandmarkId || !pendingRestore.current) return;
    if (view !== pendingRestore.current.targetView) return;
    const { origin: target, scrollTop } = pendingRestore.current;
    pendingRestore.current = null;
    if (scroll.current) {
      scroll.current.scrollTop = scrollTop;
    }
    if (!target) return;
    if (target.kind === 'element') {
      if (target.element.isConnected) {
        target.element.focus({ preventScroll: true });
      }
      return;
    }
    focusMarkerRef.current?.(target.kind, target.kind === 'pin' ? target.slug : target.id);
  }, [selectedSlug, selectedLandmarkId, view]);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (filters) {
        setFilters(false);
        filterButton.current?.focus();
      } else if (selectedSlug || selectedLandmarkId) close();
      else setView('map');
    }
    function outside(event: PointerEvent) {
      if (
        filters &&
        event.target instanceof Node &&
        !filterPanel.current?.contains(event.target) &&
        !filterButton.current?.contains(event.target)
      )
        setFilters(false);
    }
    window.addEventListener('keydown', escape, true);
    window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('pointerdown', outside, true);
    };
  });
  function resizeSheet(direction: number) {
    const levels = ['map', 'half', 'list'];
    setView(levels[Math.min(2, Math.max(0, levels.indexOf(view) + direction))]!);
  }
  function showList() {
    setPanelOpen(true);
    setView('list');
    if (detail) change('vuon', '');
    requestAnimationFrame(() => listRef.current?.querySelector('button')?.focus());
  }
  const count = (
    <span role="status" className={styles.count}>
      {items.length} nhà vườn <span>·</span> {openCount} đang mở
    </span>
  );
  return (
    <div className={styles.pageShell}>
      <title>Bản đồ làng hoa · vBloom</title>
      {query.isPending || query.isError ? (
        <div className={styles.loadingState}>
          <h1>Bản đồ nhà vườn</h1>
          {query.isPending ? (
            <Loading label="Đang tìm vị trí các nhà vườn…" />
          ) : (
            <ErrorState error={query.error} retry={() => void query.refetch()} />
          )}
        </div>
      ) : (
        <div
          className={styles.stage}
          data-view={view}
          data-collapsed={!panelOpen}
          data-detail={!!detail}
        >
          <header className={styles.tools}>
            <div className={styles.heading}>
              <h1>Vườn hoa Tây Tựu</h1>
              {wide && count}
              <InkIllustration name="kraft-bunch" size={86} />
            </div>
            <div className={styles.search}>
              <SearchField
                label="Tìm theo tên vườn"
                placeholder="Tìm theo tên vườn"
                value={gardenName}
                onValue={(value) => change('tim', value)}
              />
              <Switch
                name="dang-mo"
                className={styles.openSwitch}
                aria-label="Chỉ hiện vườn đang mở cửa"
                label="Đang mở"
                checked={openOnly}
                onChange={(e) => change('dang-mo', e.target.checked ? '1' : '')}
              />
              <button
                className={styles.control}
                type="button"
                ref={filterButton}
                aria-label={filterCount ? 'Bộ lọc (' + filterCount + ')' : 'Bộ lọc'}
                aria-expanded={filters}
                onClick={() => setFilters(!filters)}
              >
                <Icon name="filter" />
                <span>Bộ lọc</span>
                {filterCount > 0 && <b>{filterCount}</b>}
              </button>
            </div>
            <div
              ref={filterPanel}
              className={styles.filters}
              data-open={filters ? 'true' : undefined}
              inert={!filters || undefined}
            >
              <label htmlFor="map-category">
                {month ? 'Loại hoa trong mùa' : 'Loại hoa chính'}
              </label>
              <Select
                id="map-category"
                name="phan-loai"
                value={category}
                onChange={(e) => change('phan-loai', e.target.value)}
              >
                <option value="">Tất cả loại hoa</option>
                {categories.data?.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </Select>
              {categories.isError && (
                <ErrorState error={categories.error} retry={() => void categories.refetch()} />
              )}
              <label htmlFor="map-season">Tháng thường có hoa</label>
              <Select
                id="map-season"
                name="thang"
                value={month}
                onChange={(event) => change('thang', event.target.value)}
              >
                <option value="">Tất cả các tháng</option>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Tháng {i + 1}
                  </option>
                ))}
              </Select>
              <Switch
                name="workshop"
                label="Có trải nghiệm"
                checked={workshopOnly}
                onChange={(e) => change('workshop', e.target.checked ? '1' : '')}
              />
              <Button
                onClick={() => {
                  setFilters(false);
                  filterButton.current?.focus();
                }}
              >
                Xem {items.length} nhà vườn
              </Button>
            </div>
          </header>
          <section className={styles.mapStage} aria-label="Bản đồ tương tác Tây Tựu">
            <div className={styles.topActions}>
              <button
                className={styles.control}
                type="button"
                aria-label={panelOpen ? 'Thu gọn bảng lọc' : 'Bộ lọc và danh sách'}
                aria-expanded={panelOpen}
                onClick={() => setPanelOpen(!panelOpen)}
              >
                <Icon name="panelLeft" />
              </button>
              <Switch
                className={styles.layer}
                name="diem-chung"
                aria-label="Điểm chung của làng"
                aria-checked={showLandmarks}
                label={showLandmarks ? 'Điểm chung: Đang bật' : 'Điểm chung: Đang tắt'}
                checked={showLandmarks}
                onChange={(e) => change('diem-chung', e.target.checked ? '' : '0')}
              />
            </div>
            {showLandmarks && landmarkQuery.isError && (
              <div role="alert" className={styles.tileError}>
                Chưa tải được các điểm chung của làng. Ghim nhà vườn vẫn dùng được.
                <Button tone="quiet" onClick={() => void landmarkQuery.refetch()}>
                  Thử tải lại điểm chung
                </Button>
              </div>
            )}
            <MapCanvas
              data={query.data}
              previewPoint={preview}
              filtered={!!(search || category || month || workshopOnly || openOnly)}
              items={items}
              landmarks={landmarks}
              selectedLandmark={landmark?.id ?? null}
              selected={selectedPin?.slug ?? null}
              onSelect={(slug) => choose('vuon', slug, { kind: 'pin', slug })}
              onSelectLandmark={(id) => choose('diem', id, { kind: 'landmark', id })}
              focusMarkerRef={focusMarkerRef}
              onShowList={showList}
              onClose={close}
              hover={hover}
              onHover={setHover}
            />
            <details className={styles.legend}>
              <summary>
                <Icon name="info" />
                Chú giải
              </summary>
              <div>
                {(Object.keys(legend) as (keyof typeof legend)[]).map((state) => (
                  <StatusDot key={state} state={state}>
                    {legend[state]}
                  </StatusDot>
                ))}
              </div>
            </details>
          </section>
          <div className={styles.rail}>
            <div className={styles.dock}>
              <button
                className={styles.handle}
                type="button"
                aria-label={view === 'list' ? 'Thu gọn' : 'Mở rộng'}
                onPointerDown={(e) => {
                  dragStart.current = e.clientY;
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerCancel={() => {
                  dragStart.current = null;
                }}
                onPointerUp={(e) => {
                  if (dragStart.current === null) return;
                  const delta = dragStart.current - e.clientY;
                  if (Math.abs(delta) > 22) resizeSheet(Math.sign(delta));
                  else resizeSheet(view === 'list' ? -1 : 1);
                  dragStart.current = null;
                }}
                onClick={(e) => {
                  if (!e.detail) resizeSheet(view === 'list' ? -1 : 1);
                }}
              />
              {!detail && (
                <>
                  {count}
                  <Segmented
                    label="Cách xem"
                    value={view === 'list' ? 'list' : 'map'}
                    options={views}
                    onChange={setView}
                  />
                </>
              )}
            </div>
            {selectedPin ? (
              <FarmDetailSheet
                key={selectedPin.slug}
                pin={selectedPin}
                closeRef={detailCloseRef}
                onClose={close}
              />
            ) : null}
            <div ref={scroll} className={styles.results} hidden={!!detail}>
              {!items.length && (
                <div className={styles.empty}>
                  <h2>
                    {openOnly && !search ? 'Chưa có vườn đang mở cửa' : 'Chưa có nhà vườn phù hợp'}
                  </h2>
                  {search ? (
                    <Button tone="quiet" onClick={() => change('tim', '')}>
                      Xóa tên vườn
                    </Button>
                  ) : openOnly ? (
                    <Button tone="quiet" onClick={() => change('dang-mo', '')}>
                      Xem cả vườn đang đóng cửa
                    </Button>
                  ) : filterCount > 0 ? (
                    <Button
                      tone="quiet"
                      onClick={() => {
                        setPreview(null);
                        const next = new URLSearchParams(params);
                        next.delete('phan-loai');
                        next.delete('thang');
                        next.delete('workshop');
                        setParams(next);
                      }}
                    >
                      Xóa bộ lọc
                    </Button>
                  ) : null}
                </div>
              )}
              <section ref={listRef} className={styles.list} aria-label="Danh sách nhà vườn">
                {items.map((pin) => (
                  <article key={pin.slug}>
                    <button
                      type="button"
                      className={styles.row}
                      data-garden={pin.slug}
                      data-active={hover === pin.slug}
                      onMouseEnter={() => previewLocation(pin)}
                      onMouseLeave={() => previewLocation(null)}
                      onFocus={() => setHover(pin.slug)}
                      onBlur={() => setHover(null)}
                      onClick={(event) =>
                        choose('vuon', pin.slug, { kind: 'element', element: event.currentTarget })
                      }
                    >
                      <span className={styles.avatar}>
                        <Photo media={pin.cover ?? pin.avatar} alt="" ratio="1/1" />
                      </span>
                      <span className={styles.rowBody}>
                        <span className={styles.rowName}>{pin.name}</span>
                        <span className={styles.hours}>
                          {pin.mainCategory}
                          {!!pin.experiences?.length && ' · Có trải nghiệm'}
                        </span>
                        <StatusDot state={pin.visit.state}>{shortStatus(pin)}</StatusDot>
                      </span>
                      <Icon name="chevron" />
                      <span className={styles.srOnly}>Xem ghim</span>
                    </button>
                  </article>
                ))}
              </section>
              {showLandmarks && landmarkQuery.isSuccess && (
                <LandmarkSection
                  landmarks={landmarks}
                  selected={selectedLandmarkId}
                  onPreview={previewLocation}
                  onSelect={(point) => choose('diem', point.id)}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function shortStatus({ visit }: Pin) {
  const closing = visit.todayHours?.split('–')[1];
  if (visit.state === 'open' && closing) return 'Mở đến ' + closing;
  if (visit.state === 'none') return 'Không đón khách';
  return visit.label
    .replace('Đã đóng cửa — mở lại hôm nay lúc ', 'Mở lại lúc ')
    .replace('Đã đóng cửa — mở lại ngày mai lúc ', 'Mai mở lúc ');
}
function FarmDetailSheet({
  pin,
  closeRef,
  onClose,
}: {
  pin: Pin;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const firstTour = pin.experiences
    ?.filter((exp) => exp.nextSlot)
    .sort((a, b) =>
      (a.nextSlot!.visitDate + a.nextSlot!.startTime).localeCompare(
        b.nextSlot!.visitDate + b.nextSlot!.startTime,
      ),
    )[0];
  const callablePhone = pin.phone && /^\d+$/.test(pin.phone) ? pin.phone : null;

  return (
    <aside className={styles.detailSheet} aria-label={`Chi tiết ${pin.name}`}>
      <div className={styles.detailHeader}>
        <div>
          <StatusDot state={pin.visit.state}>{pin.visit.label}</StatusDot>
          <h2>{pin.name}</h2>
        </div>
        <button
          ref={closeRef}
          type="button"
          className={styles.detailCloseBtn}
          aria-label="Đóng chi tiết nhà vườn"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>

      <div className={styles.detailActions}>
        <a
          className={styles.detailPrimaryLink}
          href={googleMapsDirectionsUrl(pin.lat, pin.lng)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Chỉ đường
        </a>
        {callablePhone && (
          <a className={styles.detailSecondaryLink} href={`tel:${callablePhone}`}>
            Gọi {callablePhone}
          </a>
        )}
        <Link className={styles.detailSecondaryLink} to={`/nha-vuon/${pin.slug}?muc=lich-don`}>
          Xem hồ sơ
        </Link>
        {firstTour && (
          <Link className={styles.detailPrimaryLink} to={`/trai-nghiem/${firstTour.slug}`}>
            Đặt lịch tham quan
          </Link>
        )}
      </div>
      <div className={styles.detailPhoto}>
        <Photo
          media={pin.cover ?? pin.avatar}
          alt={pin.name}
          ratio="16/9"
          sizes="(max-width: 1023px) 92vw, 340px"
        />
      </div>

      <dl className={styles.detailFacts}>
        {pin.visit.state !== 'paused' && pin.visit.todayHours && (
          <div>
            <dt>Giờ hôm nay</dt>
            <dd>{pin.visit.todayHours}</dd>
          </div>
        )}
        {pin.mainCategory && (
          <div>
            <dt>Hoa chính</dt>
            <dd>{pin.mainCategory}</dd>
          </div>
        )}
        <div>
          <dt>Địa chỉ</dt>
          <dd>{pin.address}</dd>
        </div>
        {pin.phone && !callablePhone && (
          <div>
            <dt>Liên hệ</dt>
            <dd>{pin.phone}</dd>
          </div>
        )}
      </dl>

      {pin.notes && <p>{pin.notes}</p>}
      {pin.activities.length > 0 && (
        <ul className={styles.detailTags}>
          {pin.activities.map((activity) => (
            <li key={activity}>{activityNames[activity] ?? activity}</li>
          ))}
        </ul>
      )}

      {pin.experiences && pin.experiences.length > 0 && (
        <div className={styles.detailTours}>
          <h3>Trải nghiệm tại vườn</h3>
          {pin.experiences.map((exp) => (
            <Link key={exp.slug} to={`/trai-nghiem/${exp.slug}`} className={styles.detailTourCard}>
              <strong>{exp.title}</strong>
              <span>
                {exp.durationMinutes ? `${exp.durationMinutes} phút · ` : ''}
                {money(Number(exp.pricePerGuestVnd))} / người
              </span>
              {exp.nextSlot ? (
                <small>
                  Gần nhất: {date(exp.nextSlot.visitDate)} · {exp.nextSlot.startTime} (còn{' '}
                  {exp.nextSlot.spotsLeft} chỗ)
                </small>
              ) : (
                <small>Chưa có lịch còn chỗ</small>
              )}
            </Link>
          ))}
        </div>
      )}
    </aside>
  );
}

/** Danh sách điểm chung, hoặc dòng "chưa có điểm nào" khi BQL chưa hiển thị điểm nào. */
function LandmarkSection({
  landmarks,
  selected,
  onSelect,
  onPreview,
}: {
  landmarks: Landmark[];
  selected: string | null;
  onSelect: (landmark: Landmark) => void;
  onPreview: (point: Landmark | null) => void;
}) {
  return landmarks.length ? (
    <LandmarkList
      onPreview={onPreview}
      landmarks={landmarks}
      selected={selected}
      onSelect={onSelect}
    />
  ) : (
    <p className={styles.landmarksEmpty}>Chưa có điểm chung nào của làng được hiển thị.</p>
  );
}
