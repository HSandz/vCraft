import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { SearchField, Select } from '../../components/controls';
import { PriceTag } from '../../components/design';
import { Disclosure } from '../../components/disclosure';
import { Drawer } from '../../components/drawer';
import { PanelPresence } from '../../components/panel-presence';
import { Icon } from '../../components/icons';
import { TabIndicator } from '../../components/tabs';
import {
  Button,
  Field,
  Notice,
  Pagination,
  Photo,
  StatusPill,
  type PillTone,
} from '../../components/ui';
import { date, dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import { useTabStrip } from '../../lib/use-active-in-view';
import { farmAccess, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { EvidenceField, evidenceFiles, vnd } from '../payments/commercial';
import { uploadEvidence } from '../workspace/api';
import { useWorkspaceQuery } from '../workspace/data';
import { ActionMenu } from '../workspace/action-menu';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable, type Column } from '../workspace/data-table';
import { DetailLayout } from '../workspace/detail-layout';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  addTourSlot,
  checkInBooking,
  createTourExperience,
  tourBookingLabel,
  TOUR_TYPE_LABELS,
  type FarmTourManageData,
  type ManagedTourSlot,
  type TourType,
} from './api';
import {
  buildGateSessions,
  filterGateBookings,
  GATE_TIMING_LABELS,
  groupGateBookingsBySession,
  isOpenReport,
  matchesGateStatus,
  resolveGateStatusFilter,
  resolveManageTab,
  resolveSelectedSession,
  type GateStatusFilter,
  type GateTiming,
  type ManagedBooking,
  type ManageTab,
} from './gate-sessions';
import styles from './tourism.module.css';
import { useTicketRefresh } from './ticket-refresh';

const BOOKING_TONES: Record<string, PillTone> = {
  pending_payment: 'warn',
  confirmed: 'info',
  checked_in: 'success',
  completed: 'success',
  cancelled: 'danger',
  no_show: 'neutral',
};

const TIMING_TONES: Record<GateTiming, PillTone> = {
  ongoing: 'success',
  upcoming: 'info',
  past: 'neutral',
};

const STATUS_FILTER_OPTIONS: readonly { key: GateStatusFilter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'waiting', label: 'Chờ soát vé' },
  { key: 'checked_in', label: 'Đã soát vé' },
  { key: 'pending_payment', label: 'Chờ thanh toán' },
  { key: 'reported', label: 'Khách báo' },
  { key: 'closed', label: 'Đã hủy / Hết hạn / Không đến' },
];

const GATE_PAGE_SIZE = 15;

/** Cột gọn khi tên buổi và ngày giờ đã nằm ở tiêu đề đầu nhóm buổi (FARM-07). */
const sessionBookingColumns: Column<ManagedBooking>[] = [
  {
    key: 'code',
    header: 'Mã vé / Khách',
    title: true,
    cell: (b) => (
      <span className={styles.cellStack}>
        <strong>{b.code}</strong>
        <small>{b.buyerName}</small>
      </span>
    ),
  },
  { key: 'guests', header: 'Số khách', numeric: true, cell: (b) => b.guests },
  { key: 'total', header: 'Tiền', numeric: true, cell: (b) => vnd(b.totalVnd) },
  {
    key: 'status',
    header: 'Trạng thái',
    cell: (b) => (
      <span className={styles.cellStack}>
        {isOpenReport(b) ? (
          <>
            <StatusPill status="reported" label="Khách báo không được đón" tone="danger" />
            <small>{b.reportReason}</small>
          </>
        ) : (
          <StatusPill
            status={b.status}
            label={tourBookingLabel(b)}
            tone={
              b.holdExpired || (b.status === 'confirmed' && b.visitEnded)
                ? 'neutral'
                : (BOOKING_TONES[b.status] ?? 'neutral')
            }
          />
        )}
        {b.reportResolution && <small>Ban quản lý: {b.reportNote}</small>}
        {b.checkedInAt && <small>Soát vé lúc {dateTime(b.checkedInAt)}</small>}
      </span>
    ),
  },
];

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<{ rawValue?: string }[]>;
}

export function FarmTourismPage() {
  return (
    <Protected farm={{}}>
      <FarmTourismContent />
    </Protected>
  );
}

function FarmTourismContent() {
  const user = useSession().data?.user;
  const isOwner = farmAccess(user, { owner: true });
  const [params, setParams] = useSearchParams();
  const tabBaseId = useId();
  const tabRefs = useRef<Record<ManageTab, HTMLButtonElement | null>>({
    'soat-ve': null,
    lich: null,
  });

  const activeTab = resolveManageTab(params.get('muc'));
  const { stripRef, indicatorRef } = useTabStrip<HTMLDivElement>(activeTab);
  const requestedSession = params.get('buoi');
  const statusFilter = resolveGateStatusFilter(params.get('trang-thai'));
  const searchQuery = params.get('tim') ?? '';

  const query = useWorkspaceQuery<FarmTourManageData>('/api/my/tour-experiences');
  useTicketRefresh(query.data?.bookings, query);
  const [creating, setCreating] = useState(false);
  const [slotFor, setSlotFor] = useState<{
    id: string;
    title: string;
    durationMinutes: number;
  } | null>(null);
  const [allSessionsPage, setAllSessionsPage] = useState(1);

  const bookings = useMemo(() => query.data?.bookings ?? [], [query.data]);
  const experiences = useMemo(() => query.data?.experiences ?? [], [query.data]);
  const sessions = useMemo(() => buildGateSessions(bookings), [bookings]);
  const selectedSession = useMemo(
    () => resolveSelectedSession(sessions, requestedSession),
    [sessions, requestedSession],
  );
  const activeSession = useMemo(
    () =>
      selectedSession === 'all'
        ? undefined
        : sessions.find((session) => session.key === selectedSession),
    [sessions, selectedSession],
  );

  const openReports = useMemo(() => bookings.filter(isOpenReport).length, [bookings]);
  const upcomingCount = useMemo(
    () =>
      sessions
        .filter((s) => s.timing === 'ongoing' || s.timing === 'upcoming')
        .reduce((sum, s) => sum + s.waitingBookings, 0),
    [sessions],
  );

  const updateParams = (patch: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace, preventScrollReset: true });
  };

  const setTab = (tab: ManageTab) => {
    updateParams({ muc: tab === 'soat-ve' ? null : tab });
  };

  const tabs: readonly { id: ManageTab; label: string; count?: number }[] = [
    { id: 'soat-ve', label: 'Đón khách & Soát vé', count: upcomingCount || bookings.length },
    { id: 'lich', label: 'Chương trình & Lịch đón', count: experiences.length },
  ];

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const target = tabs[nextIndex]!;
    tabRefs.current[target.id]?.focus();
  };

  const scopedBookings = useMemo(
    () => (selectedSession === 'all' ? bookings : (activeSession?.bookings ?? [])),
    [selectedSession, bookings, activeSession],
  );

  const filteredBookings = useMemo(
    () =>
      filterGateBookings(bookings, {
        sessionKey: selectedSession,
        query: searchQuery,
        status: statusFilter,
      }),
    [bookings, selectedSession, searchQuery, statusFilter],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<GateStatusFilter, number> = {
      all: scopedBookings.length,
      waiting: 0,
      checked_in: 0,
      pending_payment: 0,
      reported: 0,
      closed: 0,
    };
    for (const booking of scopedBookings) {
      if (matchesGateStatus(booking, 'waiting')) counts.waiting += 1;
      if (matchesGateStatus(booking, 'checked_in')) counts.checked_in += 1;
      if (matchesGateStatus(booking, 'pending_payment')) counts.pending_payment += 1;
      if (matchesGateStatus(booking, 'reported')) counts.reported += 1;
      if (matchesGateStatus(booking, 'closed')) counts.closed += 1;
    }
    return counts;
  }, [scopedBookings]);

  const activeSessions = sessions.filter((s) => s.timing === 'ongoing' || s.timing === 'upcoming');
  const pastSessions = sessions.filter((s) => s.timing === 'past');
  const totalAllPages = Math.max(1, Math.ceil(filteredBookings.length / GATE_PAGE_SIZE));
  const safeAllPage = Math.min(allSessionsPage, totalAllPages);
  const groupedAllSessions = useMemo(() => {
    if (selectedSession !== 'all') return [];
    const slice = filteredBookings.slice(
      (safeAllPage - 1) * GATE_PAGE_SIZE,
      safeAllPage * GATE_PAGE_SIZE,
    );
    return groupGateBookingsBySession(slice);
  }, [selectedSession, filteredBookings, safeAllPage]);

  return (
    <Workspace
      title="Tham quan & Đón khách"
      actions={
        isOwner ? (
          <Button type="button" onClick={() => setCreating(true)}>
            <Icon name="plus" />
            Tạo trải nghiệm tham quan mới
          </Button>
        ) : undefined
      }
    >
      <div
        ref={stripRef}
        className={styles.manageTabs}
        role="tablist"
        aria-label="Khu vực quản lý tham quan"
      >
        {tabs.map((tab, index) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[tab.id] = node;
              }}
              id={`${tabBaseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${tabBaseId}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={styles.manageTab}
              onClick={() => setTab(tab.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              <span>{tab.label}</span>
              {query.data && tab.count !== undefined && (
                <span className={styles.manageTabCount}>{tab.count}</span>
              )}
            </button>
          );
        })}
        <TabIndicator ref={indicatorRef} />
      </div>

      {activeTab === 'soat-ve' ? (
        <div
          id={`${tabBaseId}-panel-soat-ve`}
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-soat-ve`}
        >
          <DetailLayout asideFirst aside={<GateCheckIn />}>
            <QueryContent query={query}>
              {() => (
                <section className={styles.panel} aria-labelledby="gate-guests-heading">
                  <div className={styles.gateListHead}>
                    <h2 id="gate-guests-heading">Danh sách khách cần đón</h2>
                    {selectedSession !== 'all' && (
                      <Button
                        type="button"
                        tone="quiet"
                        onClick={() => updateParams({ buoi: 'all', 'trang-thai': null })}
                      >
                        Xem tất cả buổi ({bookings.length})
                      </Button>
                    )}
                  </div>

                  {openReports > 0 && (
                    <Notice
                      tone="warning"
                      action={
                        statusFilter !== 'reported' && (
                          <Button
                            type="button"
                            tone="quiet"
                            onClick={() =>
                              updateParams({ buoi: 'all', 'trang-thai': 'reported', tim: null })
                            }
                          >
                            Xem vé bị báo ({openReports})
                          </Button>
                        )
                      }
                    >
                      {openReports} vé bị khách báo vườn không đón. Tiền vé tạm giữ chờ Ban quản lý
                      xử lý.
                    </Notice>
                  )}

                  {!bookings.length ? (
                    <p className={styles.metaMuted}>
                      Chưa có khách đặt vé. Khi khách đặt lịch, danh sách theo từng buổi sẽ hiển thị
                      tại đây.
                    </p>
                  ) : (
                    <>
                      <div className={styles.gateControls}>
                        <Field name="gate-session" label="Buổi đón khách">
                          <Select
                            id="gate-session"
                            value={selectedSession}
                            onChange={(e) =>
                              updateParams({ buoi: e.target.value, 'trang-thai': null })
                            }
                          >
                            {activeSessions.length > 0 && (
                              <optgroup label="Đang diễn ra & sắp tới">
                                {activeSessions.map((session) => (
                                  <option key={session.key} value={session.key}>
                                    {date(session.visitDate)} · {session.startTime}–
                                    {session.endTime} · {session.experienceTitle} (
                                    {session.bookings.length} vé, {session.totalGuests} khách)
                                    {session.timing === 'ongoing' ? ' · Đang diễn ra' : ''}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            <option value="all">Tất cả buổi ({bookings.length} vé)</option>
                            {pastSessions.length > 0 && (
                              <optgroup label="Buổi đã qua">
                                {pastSessions.map((session) => (
                                  <option key={session.key} value={session.key}>
                                    {date(session.visitDate)} · {session.startTime}–
                                    {session.endTime} · {session.experienceTitle} (
                                    {session.bookings.length} vé, {session.totalGuests} khách)
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </Select>
                        </Field>
                        <div className={styles.searchFieldWrap}>
                          <span className={styles.searchFieldLabel} aria-hidden="true">
                            Tìm tên khách hoặc mã vé
                          </span>
                          <SearchField
                            id="gate-search"
                            label="Tìm tên khách hoặc mã vé"
                            value={searchQuery}
                            placeholder="Nhập tên khách hoặc mã TTV-…"
                            onValue={(value) => updateParams({ tim: value }, true)}
                          />
                        </div>
                      </div>

                      {activeSession && (
                        <div className={styles.sessionBanner}>
                          <div className={styles.sessionBannerTop}>
                            <StatusPill
                              status={activeSession.timing}
                              label={GATE_TIMING_LABELS[activeSession.timing]}
                              tone={TIMING_TONES[activeSession.timing]}
                            />
                            <strong className={styles.sessionWhen}>
                              {date(activeSession.visitDate)} · {activeSession.startTime}–
                              {activeSession.endTime}
                            </strong>
                            <span className={styles.sessionExpName}>
                              {activeSession.experienceTitle}
                            </span>
                          </div>
                          <p className={styles.sessionStats}>
                            <span>
                              Chờ soát vé: <strong>{activeSession.waitingGuests} khách</strong> (
                              {activeSession.waitingBookings} vé)
                            </span>
                            <span>
                              Đã soát vé: <strong>{activeSession.checkedInGuests} khách</strong> (
                              {activeSession.checkedInBookings} vé)
                            </span>
                            <span>Tổng: {activeSession.bookings.length} vé</span>
                          </p>
                        </div>
                      )}

                      <div
                        className={styles.gateChips}
                        role="group"
                        aria-label="Lọc vé theo trạng thái"
                      >
                        {STATUS_FILTER_OPTIONS.filter(
                          (opt) => opt.key !== 'reported' || statusCounts.reported > 0,
                        ).map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            className={styles.gateChip}
                            aria-pressed={statusFilter === opt.key}
                            onClick={() =>
                              updateParams({ 'trang-thai': opt.key === 'all' ? null : opt.key })
                            }
                          >
                            <span>{opt.label}</span>
                            <span className={styles.gateChipCount}>{statusCounts[opt.key]}</span>
                          </button>
                        ))}
                      </div>

                      {filteredBookings.length > 0 ? (
                        activeSession ? (
                          <DataTable
                            key={`${selectedSession}|${statusFilter}|${searchQuery}`}
                            label="Danh sách vé của buổi đã chọn"
                            columns={sessionBookingColumns}
                            rows={filteredBookings}
                            pageSize={GATE_PAGE_SIZE}
                            rowKey={(b) => b.id}
                          />
                        ) : (
                          <div className={styles.sessionGroups}>
                            {groupedAllSessions.map((groupItem) => (
                              <section
                                key={groupItem.key}
                                className={styles.sessionGroup}
                                aria-label={`Buổi ${date(groupItem.visitDate)} ${groupItem.startTime}–${groupItem.endTime}`}
                              >
                                <header className={styles.sessionGroupHead}>
                                  <div className={styles.sessionGroupTitle}>
                                    <StatusPill
                                      status={groupItem.timing}
                                      label={GATE_TIMING_LABELS[groupItem.timing]}
                                      tone={TIMING_TONES[groupItem.timing]}
                                    />
                                    <strong>
                                      {date(groupItem.visitDate)} · {groupItem.startTime}–
                                      {groupItem.endTime}
                                    </strong>
                                    <span>{groupItem.experienceTitle}</span>
                                  </div>
                                  <span className={styles.sessionGroupCount}>
                                    {groupItem.bookings.length} vé · {groupItem.totalGuests} khách
                                  </span>
                                </header>
                                <DataTable
                                  label={`Danh sách vé buổi ${date(groupItem.visitDate)}`}
                                  columns={sessionBookingColumns}
                                  rows={groupItem.bookings}
                                  rowKey={(b) => b.id}
                                />
                              </section>
                            ))}
                            {filteredBookings.length > GATE_PAGE_SIZE && (
                              <Pagination
                                total={filteredBookings.length}
                                page={safeAllPage}
                                size={GATE_PAGE_SIZE}
                                onPage={setAllSessionsPage}
                              />
                            )}
                          </div>
                        )
                      ) : (
                        <div className={styles.gateEmpty}>
                          <p className={styles.metaMuted}>
                            Không có vé khớp bộ lọc hiện tại
                            {activeSession
                              ? ` trong buổi ${date(activeSession.visitDate)} (${activeSession.startTime}–${activeSession.endTime})`
                              : ''}
                            .
                          </p>
                          <div className={styles.row}>
                            {(searchQuery || statusFilter !== 'all') && (
                              <Button
                                type="button"
                                tone="secondary"
                                onClick={() => updateParams({ tim: null, 'trang-thai': null })}
                              >
                                Bỏ lọc tìm kiếm
                              </Button>
                            )}
                            {selectedSession !== 'all' && (
                              <Button
                                type="button"
                                tone="quiet"
                                onClick={() => updateParams({ buoi: 'all' })}
                              >
                                Tìm trong tất cả buổi
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}
            </QueryContent>
          </DetailLayout>
        </div>
      ) : (
        <div
          id={`${tabBaseId}-panel-lich`}
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-lich`}
        >
          <QueryContent
            query={query}
            empty={(data) => !data.experiences.length}
            emptyTitle="Chưa có trải nghiệm tham quan"
            next={
              isOwner ? (
                <Button type="button" onClick={() => setCreating(true)}>
                  <Icon name="plus" />
                  Tạo trải nghiệm tham quan mới
                </Button>
              ) : (
                'Chủ nhà vườn chưa mở trải nghiệm tham quan nào.'
              )
            }
          >
            {(data) => (
              <section className={styles.panel}>
                <div className={styles.gateListHead}>
                  <h2>Trải nghiệm &amp; lịch đón khách</h2>
                  {!isOwner && (
                    <span className={styles.metaMuted}>
                      Chế độ xem lịch (chỉ chủ vườn chỉnh sửa chương trình và khung giờ)
                    </span>
                  )}
                </div>
                <ul className={styles.cards}>
                  {data.experiences.map((exp) => (
                    <li key={exp.id} className={styles.card}>
                      <div className={styles.expHead}>
                        <div className={styles.expTitle}>
                          <strong>{exp.title}</strong>
                          <span className={styles.tagRow}>
                            <StatusPill
                              status="type"
                              label={TOUR_TYPE_LABELS[exp.type]}
                              tone="accent"
                            />
                            <StatusPill status="duration" label={`${exp.durationMinutes} phút`} />
                          </span>
                        </div>
                        <PriceTag
                          price={Number(exp.pricePerGuestVnd)}
                          unit="khách"
                          caption="Giá mỗi khách"
                        />
                      </div>
                      {exp.photos.length > 0 && (
                        <div className={styles.manageGallery}>
                          {exp.photos.map((photo, idx) => (
                            <Photo key={photo.id} media={photo} alt={`${exp.title} ${idx + 1}`} />
                          ))}
                        </div>
                      )}
                      <div className={styles.slotHead}>
                        <h3>Lịch đón khách, {exp.slots.length} khung giờ</h3>
                        {isOwner && (
                          <Button type="button" tone="secondary" onClick={() => setSlotFor(exp)}>
                            <Icon name="plus" />
                            Thêm khung giờ
                          </Button>
                        )}
                      </div>
                      {isOwner && exp.slots.some((s) => s.canStop || s.canCancel) && (
                        <p className={styles.metaMuted}>
                          Ngừng nhận khách thì vé đã đặt vẫn giữ. Hủy buổi thì mọi vé bị hủy và
                          khách được hoàn tiền.
                        </p>
                      )}
                      <SlotMonths slots={exp.slots} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </QueryContent>
        </div>
      )}

      <PanelPresence>
        {creating && <CreateExperienceDrawer onClose={() => setCreating(false)} />}
      </PanelPresence>
      <PanelPresence>
        {slotFor && <AddSlotDrawer experience={slotFor} onClose={() => setSlotFor(null)} />}
      </PanelPresence>
    </Workspace>
  );
}

/** Số khung giờ sắp tới hiện sẵn; phần còn lại nằm trong khối thu gọn. */
const NEAR_SLOTS = 8;

/** Khung giờ gom theo tháng thành các ô nhỏ, không phải mỗi khung một thanh hết bề ngang. */
function SlotMonths({ slots }: { slots: FarmTourManageData['experiences'][number]['slots'] }) {
  const ordered = [...slots].sort((a, b) =>
    (a.visitDate + a.startTime).localeCompare(b.visitDate + b.startTime),
  );
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );
  const past = ordered.filter((slot) => slot.visitDate.slice(0, 10) < today);
  const ahead = ordered.filter((slot) => slot.visitDate.slice(0, 10) >= today);
  const later = ahead.slice(NEAR_SLOTS);
  return (
    <>
      <MonthGroups slots={ahead.slice(0, NEAR_SLOTS)} />
      {later.length > 0 && (
        <Disclosure
          summary={`Các khung giờ sau ${date(ahead[NEAR_SLOTS - 1]!.visitDate)} (${later.length})`}
        >
          <MonthGroups slots={later} />
        </Disclosure>
      )}
      {past.length > 0 && (
        <Disclosure summary={`Khung giờ đã qua (${past.length})`}>
          <MonthGroups slots={past} />
        </Disclosure>
      )}
    </>
  );
}

function MonthGroups({ slots }: { slots: FarmTourManageData['experiences'][number]['slots'] }) {
  const months = new Map<string, typeof slots>();
  for (const slot of slots) {
    const key = date(slot.visitDate).slice(3);
    months.set(key, [...(months.get(key) ?? []), slot]);
  }
  return (
    <>
      {[...months].map(([month, items]) => (
        <section key={month} aria-label={`Tháng ${month}`}>
          <h4 className={styles.monthTitle}>Tháng {month}</h4>
          <ul className={styles.slotGrid}>
            {items.map((slot) => (
              <li key={slot.id} data-full={slot.spotsLeft === 0 || undefined}>
                <div className={styles.slotTop}>
                  <strong>{date(slot.visitDate).slice(0, 5)}</strong>
                  <SlotActions slot={slot} />
                </div>
                <span>
                  {slot.startTime}–{slot.endTime}
                </span>
                <small>
                  {slot.bookedGuests}/{slot.maxGuests} chỗ
                  {slot.status === 'closed' && ', ngừng nhận'}
                </small>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Ngừng nhận khách (vé giữ nguyên) và hủy buổi (hoàn tiền) là hai việc khác nhau. */
function SlotActions({ slot }: { slot: ManagedTourSlot }) {
  if (!slot.canStop && !slot.canReopen && !slot.canCancel) return null;
  const name = `${date(slot.visitDate)} ${slot.startTime}`;
  const status = {
    version: slot.version,
    maxGuests: slot.maxGuests,
    priceOverrideVnd: slot.priceOverrideVnd,
  };
  return (
    <ActionMenu compact context={`khung giờ ${name}`}>
      {slot.canStop && (
        <Command
          endpoint={`/api/my/tour-slots/${slot.id}`}
          method="PUT"
          label="Ngừng nhận khách"
          body={{ ...status, status: 'closed' }}
          confirm={`Khách mới không đặt được khung ${name}. ${slot.activeBookings} vé đã đặt vẫn giữ nguyên và vườn vẫn phải đón.`}
        />
      )}
      {slot.canReopen && (
        <Command
          endpoint={`/api/my/tour-slots/${slot.id}`}
          method="PUT"
          label="Mở lại nhận khách"
          body={{ ...status, status: 'open' }}
        />
      )}
      {slot.canCancel && (
        <Command
          endpoint={`/api/tour-slots/${slot.id}/cancel`}
          label="Hủy buổi"
          body={{ version: slot.version }}
          reason="required"
          reasonField={{
            key: 'reason',
            label: 'Lý do hủy buổi',
            min: 5,
            max: 300,
            hint: 'Khách sẽ đọc được lý do này.',
          }}
          danger
          confirm={`Khung ${name} sẽ đóng và ${slot.activeBookings} vé bị hủy. Vườn hoàn ${vnd(slot.refundTotalVnd)} cho ${slot.paidBookings} vé đã trả tiền. Không hoàn tác được.`}
        />
      )}
    </ActionMenu>
  );
}

function GateCheckIn() {
  const client = useQueryClient();
  const [code, setCode] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const checkIn = useWrite(checkInBooking, () => {
    setCode('');
    void client.invalidateQueries({ queryKey: ['workspace'] });
    notify.success('Đã soát vé đón khách thành công');
  });

  useEffect(() => {
    if (!cameraOn) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia || !DetectorCtor) {
        setCameraMessage(
          'Trình duyệt chưa hỗ trợ quét QR tự động. Vui lòng nhập cả chuỗi dưới mã QR của khách.',
        );
        setCameraOn(false);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new DetectorCtor({ formats: ['qr_code'] });
        timer = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const found = await detector.detect(videoRef.current);
            const raw = found[0]?.rawValue?.trim();
            if (raw) {
              const match = raw.match(/TTV-\d{4}-[A-Z0-9]{4}\.[A-F0-9]{16}/i);
              const extracted = (match ? match[0] : raw).toUpperCase();
              setCode(extracted);
              setCameraOn(false);
            }
          } catch {
            // Bỏ qua khung hình không đọc được
          }
        }, 400);
      } catch {
        setCameraMessage('Không mở được camera. Nhập chuỗi bên dưới mã QR của khách.');
        setCameraOn(false);
      }
    }
    void start();
    return () => {
      cancelled = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [cameraOn]);

  return (
    <section className={`${styles.panel} ${styles.gateAside}`} aria-labelledby="checkin-heading">
      <h2 id="checkin-heading">Soát vé QR tại cổng vườn</h2>
      <div className={styles.row}>
        <Button type="button" tone="secondary" onClick={() => setCameraOn((v) => !v)}>
          {cameraOn ? 'Tắt camera' : 'Quét QR bằng camera'}
        </Button>
      </div>
      {cameraMessage && <p className={styles.metaMuted}>{cameraMessage}</p>}
      {cameraOn && <video ref={videoRef} className={styles.scannerVideo} muted playsInline />}
      <form
        className={styles.gate}
        onSubmit={(event) => {
          event.preventDefault();
          checkIn.submit(event, code);
        }}
      >
        <Control
          name="code"
          errors={checkIn.fields}
          label="Mã vé tham quan"
          value={code}
          placeholder="TTV-2612-AB12.9F3A..."
          hint="Nhập đủ cả chuỗi gồm dấu chấm bên dưới mã QR của khách trong giờ tham quan."
          required
          onChange={(e) => setCode(e.target.value)}
        />
        <Button type="submit" busy={checkIn.isPending}>
          Xác nhận soát vé
        </Button>
      </form>
      <Feedback error={checkIn.error} />
    </section>
  );
}

function CreateExperienceDrawer({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const create = useWrite(
    async (values: FormData) => {
      const exp = await createTourExperience({
        title: String(values.get('title') ?? '').trim(),
        type: String(values.get('type') ?? 'photo_pass') as TourType,
        description: String(values.get('description') ?? '').trim(),
        durationMinutes: Number(values.get('durationMinutes') || 60),
        pricePerGuestVnd: String(values.get('pricePerGuestVnd') ?? '').trim(),
        freeCancelHours: Number(values.get('freeCancelHours') || 24),
      });
      const files = evidenceFiles(values, 'photos');
      if (files.length) await uploadEvidence('tour-experience', exp.id, files.slice(0, 5));
      return exp;
    },
    () => {
      notify.success('Đã tạo trải nghiệm mới');
      onClose();
    },
  );

  return (
    <Drawer
      open
      size="wide"
      title="Tạo trải nghiệm tham quan mới"
      onClose={onClose}
      footer={
        <Button form={formId} busy={create.isPending}>
          Tạo trải nghiệm
        </Button>
      }
    >
      <form
        id={formId}
        className={styles.page}
        onSubmit={(event) => create.submit(event, new FormData(event.currentTarget))}
      >
        <Control
          name="title"
          errors={create.fields}
          label="Tên trải nghiệm"
          required
          minLength={4}
          maxLength={160}
        />
        <div className={styles.row}>
          <Control
            as="select"
            name="type"
            errors={create.fields}
            label="Hình thức"
            defaultValue="photo_pass"
            required
          >
            {Object.entries(TOUR_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Control>
          <Control
            name="durationMinutes"
            errors={create.fields}
            label="Thời lượng (phút)"
            type="number"
            min={15}
            max={720}
            defaultValue={90}
            required
          />
          <Control
            name="pricePerGuestVnd"
            errors={create.fields}
            label="Giá mỗi khách (đ)"
            inputMode="numeric"
            defaultValue="120000"
            required
          />
          <Control
            name="freeCancelHours"
            errors={create.fields}
            label="Hủy miễn phí trước (giờ)"
            type="number"
            min={0}
            max={168}
            defaultValue={24}
            required
          />
        </div>
        <Control
          as="textarea"
          name="description"
          errors={create.fields}
          label="Mô tả hoạt động"
          required
          minLength={10}
          maxLength={4000}
        />
        <EvidenceField name="photos" label="Ảnh trải nghiệm (tùy chọn, tối đa 5 ảnh)" max={5} />
        <Feedback error={create.error} />
      </form>
    </Drawer>
  );
}

function AddSlotDrawer({
  experience,
  onClose,
}: {
  experience: { id: string; title: string; durationMinutes: number };
  onClose: () => void;
}) {
  const formId = useId();
  const write = useWrite(
    (values: FormData) =>
      addTourSlot(experience.id, {
        visitDate: String(values.get('visitDate') ?? ''),
        startTime: String(values.get('startTime') ?? ''),
        endTime: String(values.get('endTime') ?? ''),
        maxGuests: Number(values.get('maxGuests') || 10),
      }),
    () => {
      notify.success('Đã thêm khung giờ');
      onClose();
    },
  );
  return (
    <Drawer
      open
      size="wide"
      title="Thêm khung giờ"
      onClose={onClose}
      footer={
        <Button form={formId} busy={write.isPending}>
          Thêm khung giờ
        </Button>
      }
    >
      <p>
        {experience.title} · Dành ít nhất {experience.durationMinutes} phút từ lúc bắt đầu đến khi
        kết thúc.
      </p>
      <form
        id={formId}
        className={styles.slotForm}
        onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
      >
        <Control
          name="visitDate"
          errors={write.fields}
          label="Ngày đón khách"
          type="date"
          required
        />
        <Control name="startTime" errors={write.fields} label="Bắt đầu" type="time" required />
        <Control name="endTime" errors={write.fields} label="Kết thúc" type="time" required />
        <Control
          name="maxGuests"
          errors={write.fields}
          label="Số chỗ"
          type="number"
          min={1}
          max={500}
          defaultValue={12}
          required
        />
        <Feedback error={write.error} />
      </form>
    </Drawer>
  );
}
