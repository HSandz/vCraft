import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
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
  directionsUrl,
  getLandmarks,
  getPins,
  googleMapsDirectionsUrl,
  type Landmark,
  type Pin,
} from './api';
import { IllustratedMap } from './illustrated-map';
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

export function MapPage() {
  const [view, setView] = useState('map');
  const [panelOpen, setPanelOpen] = useState(true);
  const [illustrated, setIllustrated] = useState(false);
  const [filters, setFilters] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const filterPanel = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number | null>(null);
  const previousView = useRef('map');
  const origin = useRef<HTMLElement | null>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const { params, setParams } = useFilters();
  const category = params.get('phan-loai') ?? '';
  const wide = useMinWidth(1024);
  const [gardenName, setGardenName] = useState('');
  const search = fold(gardenName);
  const openOnly = params.get('dang-mo') === '1';
  const workshopOnly = params.get('workshop') === '1';
  const showLandmarks = params.get('diem-chung') !== '0';
  const selectedSlug = params.get('vuon');
  const selectedLandmarkId = params.get('diem');

  const query = useQuery({
    queryKey: ['map', category],
    queryFn: ({ signal }) => getPins(category, signal),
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
  const detail = !!selectedPin || (illustrated && !!landmark);
  const filterCount = Number(!!category) + Number(workshopOnly);
  const openCount = items.filter((item) => item.visit.state === 'open').length;

  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    for (const param of ['vuon', 'diem', 'trang']) next.delete(param);
    if (key !== 'diem' && key !== 'vuon' && scroll.current) scroll.current.scrollTop = 0;
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'phan-loai') next.delete('loai');
    if (next.toString() !== params.toString())
      setParams(next, { flushSync: true, preventScrollReset: true });
  }
  function close() {
    change('vuon', '');
    setView(previousView.current);
    setHover(null);
    const target = origin.current;
    origin.current = null;
    requestAnimationFrame(() => target?.focus({ preventScroll: true }));
  }
  function choose(key: 'diem' | 'vuon', value: string) {
    if (!detail && !landmark) {
      origin.current = document.activeElement as HTMLElement;
      previousView.current = view;
    }
    setHover(null);
    setFilters(false);
    setPanelOpen(true);
    setView('map');
    change(key, value);
  }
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
                onValue={(value) => {
                  setGardenName(value);
                  if (selectedSlug || selectedLandmarkId) change('vuon', '');
                  if (scroll.current) scroll.current.scrollTop = 0;
                }}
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
            {filters && (
              <div ref={filterPanel} className={styles.filters}>
                <label htmlFor="map-category">Loại hoa chính</label>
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
            )}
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
                label="Điểm chung"
                checked={showLandmarks}
                onChange={(e) => change('diem-chung', e.target.checked ? '' : '0')}
              />
              <button
                type="button"
                className={styles.control}
                aria-pressed={illustrated}
                onClick={() => setIllustrated(!illustrated)}
              >
                <Icon name="layers" />
                {illustrated ? 'Bản đồ thực địa' : 'Bản đồ minh họa'}
              </button>
            </div>
            {showLandmarks && landmarkQuery.isError && (
              <div role="alert" className={styles.tileError}>
                Chưa tải được các điểm chung của làng. Ghim nhà vườn vẫn dùng được.
                <Button tone="quiet" onClick={() => void landmarkQuery.refetch()}>
                  Thử tải lại điểm chung
                </Button>
              </div>
            )}
            {illustrated ? (
              <IllustratedMap
                pins={items}
                landmarks={landmarks}
                selectedPin={selectedSlug}
                selectedLandmark={selectedLandmarkId}
                onSelectPin={(slug) => choose('vuon', slug)}
                onSelectLandmark={(id) => choose('diem', id)}
                hover={hover}
                onHover={setHover}
              />
            ) : (
              <MapCanvas
                data={query.data}
                filtered={!!(search || category || workshopOnly || openOnly)}
                items={items}
                landmarks={landmarks}
                selectedLandmark={landmark?.id ?? null}
                selected={selectedPin?.slug ?? null}
                onSelect={(slug) => choose('vuon', slug)}
                onSelectLandmark={(id) => choose('diem', id)}
                onShowList={showList}
                onClose={close}
                hover={hover}
                onHover={setHover}
              />
            )}
            <details className={styles.legend}>
              <summary>
                <Icon name="info" />
                Chú giải
              </summary>
              <div data-illustrated={illustrated}>
                {(Object.keys(legend) as (keyof typeof legend)[]).map((state) =>
                  illustrated ? (
                    <span key={state} className={styles.sample} data-state={state}>
                      {legend[state]}
                    </span>
                  ) : (
                    <StatusDot key={state} state={state}>
                      {legend[state]}
                    </StatusDot>
                  ),
                )}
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
              <FarmDetailSheet key={selectedPin.slug} pin={selectedPin} onClose={close} />
            ) : illustrated && landmark ? (
              <aside className={styles.detailSheet}>
                <div className={styles.detailHeader}>
                  <h2>{landmark.name}</h2>
                  <button
                    className={styles.detailCloseBtn}
                    aria-label="Đóng chi tiết"
                    onClick={close}
                  >
                    <Icon name="close" />
                  </button>
                </div>
                <a
                  className={styles.detailPrimaryLink}
                  href={directionsUrl(landmark.lat, landmark.lng)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Chỉ đường
                </a>
                {landmark.hours}
                <p>{landmark.description}</p>
                {landmark.demo && (
                  <small>Dữ liệu minh họa, vị trí và giờ cần kiểm chứng với thực tế.</small>
                )}
              </aside>
            ) : null}
            <div ref={scroll} className={styles.results} hidden={!!detail}>
              {!items.length && (
                <div className={styles.empty}>
                  <h2>
                    {openOnly && !search ? 'Chưa có vườn đang mở cửa' : 'Chưa có nhà vườn phù hợp'}
                  </h2>
                  {search ? (
                    <Button tone="quiet" onClick={() => setGardenName('')}>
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
                        const next = new URLSearchParams(params);
                        next.delete('phan-loai');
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
                {items.map((pin, index) => (
                  <article key={pin.slug}>
                    <button
                      type="button"
                      className={styles.row}
                      data-active={hover === pin.slug}
                      onMouseEnter={() => setHover(pin.slug)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(pin.slug)}
                      onBlur={() => setHover(null)}
                      onClick={() => choose('vuon', pin.slug)}
                    >
                      <span className={styles.avatar}>
                        <Photo media={pin.cover ?? pin.avatar} alt="" ratio="1/1" />
                        {illustrated && <b>{index + 1}</b>}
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
function FarmDetailSheet({ pin, onClose }: { pin: Pin; onClose: () => void }) {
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
        <Link className={styles.detailSecondaryLink} to={`/nha-vuon/${pin.slug}`}>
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
            <dt>Liên hệ (demo)</dt>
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
}: {
  landmarks: Landmark[];
  selected: string | null;
  onSelect: (landmark: Landmark) => void;
}) {
  return landmarks.length ? (
    <LandmarkList landmarks={landmarks} selected={selected} onSelect={onSelect} />
  ) : (
    <p className={styles.landmarksEmpty}>Chưa có điểm chung nào của làng được hiển thị.</p>
  );
}
