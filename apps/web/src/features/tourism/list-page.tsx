import { useMinWidth } from '../../lib/media-query';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { BrandImage } from '../../components/brand-image';
import { Select, TextField } from '../../components/controls';
import { Segmented } from '../../components/design';
import { ActionLink, Button, Empty, ErrorState, Loading, Photo } from '../../components/ui';
import { Icon } from '../../components/icons';
import { date, money } from '../../lib/format';
import { useHeroHeader } from '../../lib/header-mode';
import {
  listTourExperiences,
  TOUR_TYPE_LABELS,
  type PublicTourExperience,
  type TourType,
} from './api';
import styles from './list.module.css';

const VIEW_MODES = [
  { value: 'tickets', label: 'Danh sách vé' },
  { value: 'weekly', label: 'Lịch tuần' },
];

// visitDate là ngày lịch Việt Nam. Tính theo UTC để múi giờ của máy khách không đổi thứ.
const dayMs = 86_400_000;
function monday(day: string) {
  const d = new Date(day);
  return d.getTime() - ((d.getUTCDay() + 6) % 7) * dayMs;
}

export function TourListPage() {
  useHeroHeader();
  const [view, setView] = useState('tickets');
  const [week, setWeek] = useState<number>();
  const [params, setParams] = useSearchParams();
  const query = useQuery({
    queryKey: ['tour-experiences'],
    queryFn: ({ signal }) => listTourExperiences(signal),
  });

  const typeFilter = params.get('loai') ?? '';
  const dateFilter = params.get('ngay') ?? '';
  const durationFilter = params.get('thoi-luong') ?? '';
  const priceFilter = params.get('gia') ?? '';
  const wide = useMinWidth(1024);
  const [expanded, setExpanded] = useState(Boolean(typeFilter || durationFilter || priceFilter));
  const minSeats = Number(params.get('cho') || 0);

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { preventScrollReset: true });
  };

  const hasFilters = Boolean(
    typeFilter || dateFilter || durationFilter || priceFilter || minSeats > 0,
  );

  const filtered = useMemo(() => {
    const list = query.data?.items ?? [];
    return list.flatMap((exp) => {
      if (typeFilter && exp.type !== typeFilter) return [];
      if (durationFilter === 'short' && exp.durationMinutes > 60) return [];
      if (durationFilter === 'medium' && (exp.durationMinutes <= 60 || exp.durationMinutes > 120))
        return [];
      if (durationFilter === 'long' && exp.durationMinutes <= 120) return [];
      const slots = exp.slots.filter((slot) => {
        if (dateFilter && slot.visitDate !== dateFilter) return false;
        if (slot.spotsLeft < Math.max(1, minSeats)) return false;
        const price = Number(slot.effectivePriceVnd ?? exp.pricePerGuestVnd);
        if (priceFilter === 'budget') return price <= 100000;
        if (priceFilter === 'mid') return price > 100000 && price <= 200000;
        if (priceFilter === 'premium') return price > 200000;
        return true;
      });
      if (!slots.length && (dateFilter || minSeats > 0 || priceFilter)) return [];
      return [{ ...exp, slots }];
    });
  }, [query.data, typeFilter, dateFilter, durationFilter, priceFilter, minSeats]);

  const days = useMemo(() => {
    const byDate = new Map<
      string,
      { exp: PublicTourExperience; slot: PublicTourExperience['slots'][number] }[]
    >();
    for (const exp of filtered) {
      for (const slot of exp.slots) {
        const arr = byDate.get(slot.visitDate) ?? [];
        arr.push({ exp, slot });
        byDate.set(slot.visitDate, arr);
      }
    }
    return Array.from(byDate.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);
  const weeks = Array.from(new Set(days.map(([day]) => monday(day))));
  const activeWeek = week !== undefined && weeks.includes(week) ? week : weeks[0];
  const weeklyGroups = days.filter(([day]) => monday(day) === activeWeek);
  const slotPath = (slug: string, id?: string) =>
    `/trai-nghiem/${slug}${id ? '?khung=' + encodeURIComponent(id) : ''}`;

  return (
    <>
      <title>Trải nghiệm làng hoa · vBloom</title>

      <section className={styles.hero} data-theme="dark">
        <BrandImage
          name="page-experience"
          mobile="page-experience-tall"
          priority
          alt="Khách tham quan vườn hoa Tây Tựu vào sáng sớm"
          className={styles.heroBg}
        />
        <div className={`${styles.wrap} ${styles.heroInner}`}>
          <p className={styles.heroEyebrow}>Ghé thăm nhà vườn · Đặt lịch trước</p>
          <h1>Trải nghiệm làng hoa Tây Tựu</h1>
          <p className={styles.heroLead}>
            Tham quan luống cúc, tự tay cắt hoa mang về hoặc dự workshop bó giấy kraft ngay tại vườn
            có lịch mở cửa xác nhận.
          </p>
        </div>
      </section>

      <section className={`${styles.wrap} ${styles.content}`}>
        <div className={styles.toolbar} role="search" aria-label="Lọc trải nghiệm">
          <div className={styles.filterGrid}>
            <div className={styles.filterField}>
              <label htmlFor="tour-date">Ngày tham quan</label>
              <TextField
                id="tour-date"
                type="date"
                value={dateFilter}
                onChange={(e) => update('ngay', e.target.value)}
              />
            </div>
            <div className={styles.filterField}>
              <label htmlFor="tour-seats">Số chỗ còn</label>
              <Select
                id="tour-seats"
                value={minSeats ? String(minSeats) : ''}
                onChange={(e) => update('cho', e.target.value)}
              >
                <option value="">Từ 1 chỗ</option>
                <option value="2">Từ 2 chỗ</option>
                <option value="4">Từ 4 chỗ</option>
                <option value="6">Từ 6 chỗ</option>
              </Select>
            </div>
            {(wide || expanded) && (
              <>
                {' '}
                <div className={styles.filterField}>
                  <label htmlFor="tour-type">Loại trải nghiệm</label>
                  <Select
                    id="tour-type"
                    value={typeFilter}
                    onChange={(e) => update('loai', e.target.value)}
                  >
                    <option value="">Tất cả loại hình</option>
                    {(Object.entries(TOUR_TYPE_LABELS) as [TourType, string][]).map(
                      ([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ),
                    )}
                  </Select>
                </div>
                <div className={styles.filterField}>
                  <label htmlFor="tour-duration">Thời lượng</label>
                  <Select
                    id="tour-duration"
                    value={durationFilter}
                    onChange={(e) => update('thoi-luong', e.target.value)}
                  >
                    <option value="">Mọi thời lượng</option>
                    <option value="short">Đến 60 phút</option>
                    <option value="medium">Từ 60 – 120 phút</option>
                    <option value="long">Trên 120 phút</option>
                  </Select>
                </div>
                <div className={styles.filterField}>
                  <label htmlFor="tour-price">Mức giá / người</label>
                  <Select
                    id="tour-price"
                    value={priceFilter}
                    onChange={(e) => update('gia', e.target.value)}
                  >
                    <option value="">Mọi mức giá</option>
                    <option value="budget">Từ 100.000đ trở xuống</option>
                    <option value="mid">100.000đ – 200.000đ</option>
                    <option value="premium">Trên 200.000đ</option>
                  </Select>
                </div>
              </>
            )}
          </div>

          {!wide && (
            <button
              className={styles.moreFilters}
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? 'Thu gọn bộ lọc' : 'Lọc thêm theo loại, thời lượng, giá'}
              {!expanded && [typeFilter, durationFilter, priceFilter].filter(Boolean).length > 0
                ? ' · Đang lọc'
                : ''}
            </button>
          )}
          <div className={styles.toolbarBottom}>
            <p className={styles.resultCount} role="status">
              {filtered.length} trải nghiệm phù hợp
            </p>
            <div className={styles.toolbarActions}>
              {hasFilters && (
                <Button tone="quiet" type="button" onClick={() => setParams({})}>
                  Xóa bộ lọc
                </Button>
              )}
              <Segmented label="Chế độ xem" value={view} options={VIEW_MODES} onChange={setView} />
            </div>
          </div>
        </div>

        {query.isPending ? (
          <Loading label="Đang tải danh sách trải nghiệm tại vườn…" />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        ) : !filtered.length ? (
          <Empty title="Chưa có trải nghiệm khớp bộ lọc">
            {hasFilters
              ? 'Thử xóa bớt bộ lọc ngày hoặc mức giá để xem thêm lịch đón khách.'
              : 'Các nhà vườn đang cập nhật khung giờ mở cửa mới.'}
          </Empty>
        ) : view === 'weekly' ? (
          weeklyGroups.length ? (
            <section role="region" aria-label="Lịch trải nghiệm theo tuần">
              {weeks.length > 1 && (
                <div className={styles.weekPicker}>
                  <label htmlFor="tour-week">Tuần có lịch</label>
                  <Select
                    id="tour-week"
                    value={activeWeek}
                    onChange={(e) => setWeek(Number(e.target.value))}
                  >
                    {weeks.map((start) => (
                      <option key={start} value={start}>
                        {date(new Date(start).toISOString())} –{' '}
                        {date(new Date(start + 6 * dayMs).toISOString())}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              <div className={styles.weekGrid} aria-live="polite">
                {weeklyGroups.map(([day, entries]) => (
                  <section key={day} className={styles.dayColumn}>
                    <h2>{date(day)}</h2>
                    {entries
                      .toSorted((a, b) => a.slot.startTime.localeCompare(b.slot.startTime))
                      .map(({ exp, slot }) => (
                        <a
                          key={slot.id}
                          href={slotPath(exp.slug, slot.id)}
                          className={styles.slotCard}
                        >
                          <span className={styles.slotTime}>
                            {slot.startTime} – {slot.endTime}
                          </span>
                          <strong>{exp.title}</strong>
                          <span className={styles.slotMeta}>
                            {exp.farmName} · Còn {slot.spotsLeft} chỗ ·{' '}
                            {money(Number(slot.effectivePriceVnd))}
                          </span>
                        </a>
                      ))}
                  </section>
                ))}
              </div>
            </section>
          ) : (
            <Empty title="Chưa có khung giờ mở">
              Chọn trải nghiệm để xem thêm lịch ở các ngày tiếp theo.
            </Empty>
          )
        ) : (
          <div className={styles.ticketList}>
            <h2 className={styles.srOnly}>Danh sách trải nghiệm</h2>
            {filtered.map((exp) => {
              const displaySlot = exp.slots[0];
              const price = Number(displaySlot?.effectivePriceVnd ?? exp.pricePerGuestVnd);
              return (
                <article key={exp.id} className={styles.excursionCard}>
                  <div className={styles.excursionMedia}>
                    <Photo
                      media={exp.photos[0]}
                      alt={exp.title}
                      sizes="(max-width: 767px) 92vw, (min-width: 1000px) 460px, 360px"
                    />
                  </div>
                  <div className={styles.excursionBody}>
                    <div className={styles.excursionMeta}>
                      <span className={styles.typePill}>{TOUR_TYPE_LABELS[exp.type]}</span>
                      <span className={styles.durationPill}>
                        <Icon name="clock" />
                        {exp.durationMinutes} phút
                      </span>
                      {exp.rating ? (
                        <span
                          className={styles.ratingPill}
                          aria-label={`${exp.rating.toLocaleString('vi-VN')} trên 5 từ ${exp.reviewCount} đánh giá`}
                        >
                          <Icon name="star" />
                          <strong>{exp.rating.toLocaleString('vi-VN')}</strong>
                          <span className={styles.ratingCount}>({exp.reviewCount})</span>
                        </span>
                      ) : null}
                    </div>
                    <div className={styles.excursionHead}>
                      <div className={styles.excursionTitleWrap}>
                        <h3>{exp.title}</h3>
                        <p className={styles.excursionFarm}>{exp.farmName}</p>
                      </div>
                      <p className={styles.excursionPrice}>
                        <strong>{money(price)}</strong>
                        <span>/ người</span>
                      </p>
                    </div>
                    <p className={styles.excursionSlot}>
                      {displaySlot ? (
                        <>
                          <strong className={styles.slotWhen}>
                            <Icon name="clock" />
                            <span>
                              {date(displaySlot.visitDate)} · {displaySlot.startTime}–
                              {displaySlot.endTime}
                            </span>
                          </strong>
                          <span className={styles.slotSpots}>
                            Còn {displaySlot.spotsLeft}/{displaySlot.maxGuests} chỗ
                          </span>
                        </>
                      ) : (
                        <>
                          <strong className={styles.slotWhen}>
                            <Icon name="clock" />
                            <span>Xem lịch mở</span>
                          </strong>
                          <span className={styles.slotSpots}>Theo lịch vườn</span>
                        </>
                      )}
                    </p>
                    <div className={styles.excursionActions}>
                      <ActionLink to={slotPath(exp.slug, displaySlot?.id)}>
                        {displaySlot ? 'Đặt giữ chỗ' : 'Xem lịch'}
                      </ActionLink>
                      <ActionLink to={`/nha-vuon/${exp.farmSlug}`} tone="quiet">
                        Xem vườn
                      </ActionLink>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
