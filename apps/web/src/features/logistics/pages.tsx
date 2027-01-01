import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router';
import { FilePicker } from '../../components/controls';
import { Disclosure } from '../../components/disclosure';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import {
  ActionLink,
  Button,
  ConfirmDialog,
  Chip,
  Empty,
  Field,
  Pagination,
  StatusPill,
  type PillTone,
} from '../../components/ui';
import { date, dateTime, unitName, vnDay } from '../../lib/format';
import { useMinWidth } from '../../lib/media-query';
import { notify } from '../../lib/notify';
import type { Media } from '../../lib/types';
import { COORDINATOR_ROLES, useSession, type User } from '../auth/api';
import { Protected } from '../auth/pages';
import type { Allocation, OrderDetail } from '../orders/api';
import { EvidencePhotos, evidenceFiles } from '../payments/commercial';
import styles from '../payments/commercial.module.css';
import { uploadEvidence } from '../workspace/api';
import { ListFilters, useListParams, useWorkspaceQuery } from '../workspace/data';
import { DataTable } from '../workspace/data-table';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import { changedDelivery, pendingLoad } from './planning';
import { quantityLabel } from '../orders/amounts';
import { createManifest, createShipment, deliverShipment, reconcileShipment } from './api';
import { ShipperRouteMap } from './route-map';
import {
  PAST_TRIPS_PAGE_PARAM,
  coordinatorOrderHref,
  countStopStatuses,
  createFarmCurrentTripsReturnState,
  createFarmPastTripsReturnState,
  defaultStopGroup,
  emptyProofDraft,
  farmPastOrderHref,
  formatSlotLabel,
  hasProofDraft,
  listCompanionStops,
  numberRouteStops,
  pickStopForGroup,
  resolveStopGroup,
  runSheetSummaryCopy,
  shortStopPlace,
  type ProofDraft,
  type StopGroup,
} from './run-sheet-model';
import runSheetStyles from './run-sheet.module.css';
import shipmentStyles from './shipment-card.module.css';

const slots = ['04:00-07:00', '08:00-11:00', '14:00-17:00', '18:00-21:00'];
const modes: Record<string, string> = {
  pickup: 'Nhận tại vườn',
  farm_delivery: 'Nhà vườn giao',
  cooperative_cold_truck: 'Xe lạnh hợp tác xã',
  '3pl': 'Đơn vị giao hàng',
};
const status: Record<string, string> = {
  planned: 'Chờ bàn giao',
  in_transit: 'Đang giao',
  delivered: 'Đã bàn giao',
  cancelled: 'Đã hủy',
};
const statusTone: Record<string, PillTone> = {
  planned: 'warn',
  in_transit: 'info',
  delivered: 'success',
  cancelled: 'danger',
};
/** Chuyến còn phải làm đứng trước chuyến đã xong hoặc đã hủy. */
const statusOrder: Record<string, number> = {
  planned: 1,
  in_transit: 0,
  delivered: 2,
  cancelled: 3,
};
const byProgress = (a: Shipment, b: Shipment) =>
  (statusOrder[a.status] ?? 4) - (statusOrder[b.status] ?? 4) ||
  (b.deliveredAt ?? '').localeCompare(a.deliveredAt ?? '') ||
  (a.scheduledOn ?? '').localeCompare(b.scheduledOn ?? '') ||
  a.timeSlot.localeCompare(b.timeSlot) ||
  a.orderCode.localeCompare(b.orderCode);

/** Giữ mọi chuyến còn mở, kể cả việc tồn và lịch sắp tới, cùng chuyến vừa giao trong ngày. */
function splitByDay(rows: Shipment[], today: string) {
  const sorted = [...rows].sort(byProgress);
  const isToday = (row: Shipment) =>
    ['planned', 'in_transit'].includes(row.status) ||
    (row.deliveredAt != null && vnDay(row.deliveredAt) === today);
  return { today: sorted.filter(isToday), past: sorted.filter((row) => !isToday(row)) };
}

const quantityText = (item: Shipment) =>
  item.items?.length
    ? item.items
        .map(
          (i) =>
            `${i.title ?? 'Hoa'} · ${i.quantity.toLocaleString('vi-VN')} ${unitName[i.unit ?? ''] ?? ''}`,
        )
        .join(' / ')
    : `${item.plannedQty.toLocaleString('vi-VN')} ${unitName[item.unit ?? ''] ?? 'đơn vị'}`;

const tripDate = (item: Shipment, today = vnDay(new Date())) => {
  if (!item.scheduledOn) return 'Chưa hẹn ngày';
  return [
    item.scheduledOn < today && ['planned', 'in_transit'].includes(item.status)
      ? 'Quá hẹn'
      : item.scheduledOn === today
        ? 'Hôm nay'
        : item.scheduledOn > today
          ? 'Sắp tới'
          : '',
    date(item.scheduledOn),
  ]
    .filter(Boolean)
    .join(' · ');
};

/** Hạn giao bù chỉ còn ý nghĩa khi chuyến chưa bàn giao và chưa bị hủy. */
const replacementDeadline = (item: Shipment) =>
  item.replacementDueAt && ['planned', 'in_transit'].includes(item.status)
    ? dateTime(item.replacementDueAt)
    : null;

/** Nhãn trạng thái chuyến giao dùng chung cho thẻ chuyến và bảng giao của người giao hàng. */
function ShipmentStatus({ value, className }: { value: string; className?: string }) {
  return (
    <StatusPill
      status={value}
      label={status[value] ?? value}
      tone={statusTone[value] ?? 'neutral'}
      className={className}
    />
  );
}

function NortheastArrow() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
  );
}

interface Shipment {
  id: string;
  scheduledOn: string | null;
  changeNote: string | null;
  allocationId: string;
  items?: { refId: string; quantity: number; title?: string; unit?: string }[] | null;
  awaitingBalance?: boolean;
  blockedReason?: string | null;
  orderId: string;
  orderCode: string;
  farmName: string;
  farmAddress?: string | null;
  farmLat?: number | null;
  farmLng?: number | null;
  mode: string;
  status: string;
  manifestCode: string | null;
  replacementDisputeId: string | null;
  replacementDueAt?: string | null;
  timeSlot: string;
  plannedQty: number;
  /** Mã đơn vị của phần việc; `null` khi không xác định được. */
  unit?: string | null;
  deliveredQty: number;
  deliveryAddress: string | null;
  recipientName: string | null;
  deliveredAt: string | null;
  otp?: string;
  photos: Media[];
  contactName?: string | null;
  contactPhone?: string | null;
}

const reasonField = { key: 'reason', min: 5, max: 300, hint: 'Từ 5 đến 300 ký tự.' };

function FailTrip({ id, after }: { id: string; after?: () => void }) {
  return (
    <Command
      danger
      reason="required"
      reasonField={{ ...reasonField, label: 'Vì sao giao không thành công?' }}
      endpoint={`/api/shipments/${id}/fail`}
      label="Giao không thành công"
      after={after ? () => after() : undefined}
      confirm="Chuyến trở về chờ bàn giao để giao lại. Mã nhận hàng và ảnh bàn giao của lần này bị bỏ. Chưa hoàn tiền cho khách; khách mua và Ban quản lý được báo."
    />
  );
}

export function DeliveryPage() {
  return (
    <Protected roles={['shipper', ...COORDINATOR_ROLES]} farm={{}}>
      <DeliveryBoard />
    </Protected>
  );
}

interface TripFeed {
  items: Shipment[];
  historyTotal: number;
  page: number;
  pageSize: number;
  today: string;
}

function DeliveryBoard() {
  const [params, setParams] = useSearchParams();
  const role = useSession().data?.user?.role;
  const coordinator = Boolean(role && (COORDINATOR_ROLES as readonly string[]).includes(role));
  const rawPage = Number(params.get(PAST_TRIPS_PAGE_PARAM));
  const args = new URLSearchParams({
    historyPage: String(Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1),
  });
  for (const [field, key] of [
    ['chuyen', 'tripId'],
    ['bang-ke', 'manifestCode'],
    ['ngay', 'scheduledOn'],
    ['trang-thai', 'status'],
    ['nguoi-giao', 'assignedTo'],
  ] as const) {
    const value = params.get(field);
    if (value) args.set(key, value);
  }
  const query = useWorkspaceQuery<TripFeed>('/api/my/shipments?' + args);
  const staff = useWorkspaceQuery<{ id: string; fullName: string }[]>(
    '/api/admin/shippers',
    coordinator,
  );
  const change = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.delete(PAST_TRIPS_PAGE_PARAM);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };
  return (
    <Workspace title="Chuyến giao hàng">
      <div className={workspace.row}>
        <Control
          name="scheduledOn"
          type="date"
          label="Ngày hẹn"
          value={params.get('ngay') ?? ''}
          onChange={(e) => change('ngay', e.target.value)}
        />
        {!coordinator && (
          <Control
            as="select"
            name="status"
            label="Trạng thái chuyến"
            value={params.get('trang-thai') ?? ''}
            onChange={(e) => change('trang-thai', e.target.value)}
          >
            <option value="">Tất cả</option>
            {Object.entries(status).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </Control>
        )}
        {coordinator && (
          <Control
            as="select"
            name="assignedTo"
            label="Người giao"
            value={params.get('nguoi-giao') ?? ''}
            onChange={(e) => change('nguoi-giao', e.target.value)}
          >
            <option value="">Tất cả</option>
            {staff.data?.map((person) => (
              <option value={person.id} key={person.id}>
                {person.fullName}
              </option>
            ))}
          </Control>
        )}
        {params.size > 0 && (
          <Button type="button" tone="quiet" onClick={() => setParams({})}>
            Xem tất cả chuyến
          </Button>
        )}
      </div>
      <QueryContent query={query}>
        {(feed) =>
          coordinator ? (
            <>
              <CoordinatorList rows={feed.items} />
              {feed.historyTotal > feed.pageSize && (
                <Pagination
                  total={feed.historyTotal}
                  size={feed.pageSize}
                  page={feed.page}
                  onPage={(page) => change(PAST_TRIPS_PAGE_PARAM, String(page))}
                />
              )}
            </>
          ) : feed.items.length ? (
            role === 'shipper' ? (
              <ShipperBoard feed={feed} />
            ) : (
              <FarmTrips feed={feed} role={role} />
            )
          ) : (
            <Empty
              title={
                params.size ? 'Không tìm thấy chuyến phù hợp' : 'Chưa có chuyến được phân công'
              }
            >
              {params.size ? 'Kiểm tra bộ lọc hoặc mở tất cả chuyến.' : null}
            </Empty>
          )
        }
      </QueryContent>
    </Workspace>
  );
}

function FarmTrips({ feed, role }: { feed: TripFeed; role?: User['role'] }) {
  const { today, past } = splitByDay(feed.items, feed.today);
  return (
    <>
      {(today.length > 0 || !past.length) && (
        <section className={workspace.panel}>
          <h2>Danh sách chuyến</h2>
          <p>
            {today.filter((t) => t.status !== 'delivered').length} chuyến đang mở ·{' '}
            {
              today.filter(
                (t) => t.status === 'planned' && t.scheduledOn && t.scheduledOn > feed.today,
              ).length
            }{' '}
            hẹn ngày tới
          </p>
          <ShipmentCards rows={today} role={role} rememberReturn />
        </section>
      )}
      <PastTrips
        rows={past}
        feed={feed}
        orderHref={(item) => farmPastOrderHref(item.orderId)}
        rememberReturn
      />
    </>
  );
}

const PAST_RETURN_KEY = 'vbloom.logistics.past-return';
const CURRENT_RETURN_KEY = 'vbloom.logistics.current-return';

interface SavedPastReturn {
  tripId: string;
  page: number;
}

interface SavedCurrentReturn {
  tripId: string;
  expandedId: string | null;
}

function readSavedPastReturn(): SavedPastReturn | null {
  try {
    const raw = window.sessionStorage.getItem(PAST_RETURN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPastReturn>;
    if (typeof parsed.tripId === 'string' && parsed.tripId) {
      return {
        tripId: parsed.tripId,
        page: typeof parsed.page === 'number' && parsed.page > 0 ? parsed.page : 1,
      };
    }
  } catch {
    // Bỏ qua khi trình duyệt chặn sessionStorage.
  }
  return null;
}

function writeSavedPastReturn(value: SavedPastReturn | null) {
  try {
    if (value) window.sessionStorage.setItem(PAST_RETURN_KEY, JSON.stringify(value));
    else window.sessionStorage.removeItem(PAST_RETURN_KEY);
  } catch {
    // Bỏ qua khi trình duyệt chặn sessionStorage.
  }
}

function readSavedCurrentReturn(): SavedCurrentReturn | null {
  try {
    const raw = window.sessionStorage.getItem(CURRENT_RETURN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedCurrentReturn>;
    if (typeof parsed.tripId === 'string' && parsed.tripId) {
      return {
        tripId: parsed.tripId,
        expandedId: typeof parsed.expandedId === 'string' ? parsed.expandedId : null,
      };
    }
  } catch {
    // Bỏ qua khi trình duyệt chặn sessionStorage.
  }
  return null;
}

function writeSavedCurrentReturn(value: SavedCurrentReturn | null) {
  try {
    if (value) window.sessionStorage.setItem(CURRENT_RETURN_KEY, JSON.stringify(value));
    else window.sessionStorage.removeItem(CURRENT_RETURN_KEY);
  } catch {
    // Bỏ qua khi trình duyệt chặn sessionStorage.
  }
}

function PastTrips({
  rows,
  feed,
  orderHref,
  rememberReturn = false,
}: {
  rows: Shipment[];
  feed: TripFeed;
  orderHref?: (item: Shipment) => string;
  rememberReturn?: boolean;
}) {
  const [, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const sectionRef = useRef<HTMLElement>(null);
  const isReturning =
    navigationType === 'POP' ||
    Boolean((location.state as { returnToList?: boolean } | null)?.returnToList);
  const [savedReturn, setSavedReturn] = useState<SavedPastReturn | null>(() =>
    rememberReturn && isReturning ? readSavedPastReturn() : null,
  );

  const current = feed.page;
  const visible = rows;

  useEffect(() => {
    if (!rememberReturn) return;
    if (!savedReturn) {
      writeSavedPastReturn(null);
      return;
    }
    if (!rows.length) return;
    writeSavedPastReturn(null);
    const frame = requestAnimationFrame(() => {
      const host = sectionRef.current;
      if (!host) return;
      const markers = host.querySelectorAll<HTMLElement>('[data-past-trip]');
      for (const marker of markers) {
        if (marker.getAttribute('data-past-trip') !== savedReturn.tripId) continue;
        const row = marker.closest('tr');
        row?.scrollIntoView({ block: 'center', behavior: 'instant' });
        row?.querySelector<HTMLAnchorElement>('a')?.focus({ preventScroll: true });
        break;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [rememberReturn, savedReturn, rows.length]);

  if (!rows.length) return null;

  const setHistoryPage = (nextPage: number) => {
    setSavedReturn(null);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextPage > 1) next.set(PAST_TRIPS_PAGE_PARAM, String(nextPage));
        else next.delete(PAST_TRIPS_PAGE_PARAM);
        return next;
      },
      { replace: true },
    );
    sectionRef.current?.scrollIntoView({ block: 'start' });
  };

  return (
    <section
      ref={sectionRef}
      className={workspace.panel}
      onClickCapture={
        rememberReturn && orderHref
          ? (event) => {
              if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              const target = event.target as HTMLElement | null;
              if (!target) return;
              const row = target.closest('tr');
              if (!row) return;
              if (target.closest('button, input, select, textarea, label, [role="button"]')) {
                return;
              }
              const anchor = target.closest('a');
              if (!anchor && window.getSelection?.()?.toString()) return;
              const tripId = row
                .querySelector<HTMLElement>('[data-past-trip]')
                ?.getAttribute('data-past-trip');
              const trip = tripId ? visible.find((item) => item.id === tripId) : undefined;
              if (!trip) return;
              const targetHref = orderHref(trip);
              if (!targetHref) return;
              writeSavedCurrentReturn(null);
              writeSavedPastReturn({ tripId: trip.id, page: current });
              event.preventDefault();
              event.stopPropagation();
              void navigate(targetHref, { state: createFarmPastTripsReturnState(current) });
            }
          : undefined
      }
    >
      <h2>Chuyến các ngày trước</h2>
      <DataTable
        label="Chuyến các ngày trước"
        rows={visible}
        rowKey={(item) => item.id}
        rowHref={orderHref}
        columns={[
          {
            key: 'trip',
            header: 'Đơn và nhà vườn',
            title: true,
            cell: (item) => (
              <>
                {item.orderCode}
                <span className={workspace.tableMeta} data-past-trip={item.id}>
                  {item.farmName}
                </span>
              </>
            ),
          },
          { key: 'qty', header: 'Số lượng', numeric: true, cell: quantityText },
          {
            key: 'address',
            header: 'Giao đến',
            cell: (item) => item.deliveryAddress || 'Bàn giao tại vườn',
          },
          { key: 'recipient', header: 'Người nhận', cell: (item) => item.recipientName ?? '—' },
          {
            key: 'delivered',
            header: 'Bàn giao lúc',
            numeric: true,
            cell: (item) => (item.deliveredAt ? dateTime(item.deliveredAt) : '—'),
          },
          {
            key: 'status',
            header: 'Trạng thái',
            bare: true,
            cell: (item) => <ShipmentStatus value={item.status} />,
          },
        ]}
      />
      {feed.historyTotal > feed.pageSize && (
        <Pagination
          total={feed.historyTotal}
          size={feed.pageSize}
          page={current}
          onPage={setHistoryPage}
        />
      )}
    </section>
  );
}

/** Người giao hàng xem các điểm còn mở, sau đó có thể tra lịch sử những ngày trước. */
function ShipperBoard({ feed }: { feed: TripFeed }) {
  const { today, past } = splitByDay(feed.items, feed.today);
  return (
    <>
      {today.length > 0 ? (
        <ShipperRunSheet stops={today} today={feed.today} />
      ) : (
        <Empty title="Chưa có điểm giao cần xử lý">
          Chuyến mới sẽ hiện ở đây ngay khi được phân công.
        </Empty>
      )}
      <PastTrips rows={past} feed={feed} />
    </>
  );
}

function ShipperRunSheet({ stops, today }: { stops: Shipment[]; today: string }) {
  const wide = useMinWidth(1000);
  const [mobilePane, setMobilePane] = useState<'map' | 'list'>('list');
  const [requestedGroup, setRequestedGroup] = useState<StopGroup | null>(null);
  const [selectedStateId, setSelectedStateId] = useState<string | null>(null);
  const [openFormId, setOpenFormId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ProofDraft | undefined>>({});
  const [mapRestoreKey, setMapRestoreKey] = useState(0);

  const activeHeadingRef = useRef<HTMLHeadingElement>(null);
  const formHeadingRef = useRef<HTMLHeadingElement>(null);
  const openFormButtonRef = useRef<HTMLButtonElement>(null);
  const rowButtonsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const returnFocusStopRef = useRef<string | null>(null);
  const cameFromMapPinRef = useRef(false);

  // Giữ lớp ghim và ô thông tin đang mở khi chỉ đổi điểm chọn hay nhập mã bàn giao.
  const entries = useMemo(() => numberRouteStops(stops), [stops]);
  const counts = countStopStatuses(stops);
  const upcoming = stops.filter(
    (stop) => stop.status === 'planned' && stop.scheduledOn && stop.scheduledOn > today,
  );
  const copy = runSheetSummaryCopy(counts, upcoming.length);
  const activeGroup = resolveStopGroup(stops, requestedGroup);
  const selectedId = pickStopForGroup(stops, activeGroup, selectedStateId, drafts);
  const selectedEntry = entries.find((entry) => entry.stop.id === selectedId) ?? entries[0]!;
  const selectedStop = selectedEntry.stop;
  const isFormOpen =
    !selectedStop.blockedReason &&
    openFormId === selectedStop.id &&
    selectedStop.status === 'in_transit';
  const companions = listCompanionStops(entries, selectedStop.id, activeGroup);
  const distinctGroups =
    Number(counts.inTransit > 0) + Number(counts.planned > 0) + Number(counts.delivered > 0);
  const defaultGroup = defaultStopGroup(stops);

  const routePoints = useMemo(
    () =>
      entries.flatMap(({ stop, order }) =>
        stop.farmLat != null && stop.farmLng != null
          ? [
              {
                id: stop.id,
                order,
                farmName: stop.farmName,
                orderCode: stop.orderCode,
                timeSlot: stop.timeSlot,
                status: stop.status,
                lat: stop.farmLat,
                lng: stop.farmLng,
              },
            ]
          : [],
      ),
    [entries],
  );

  const focusActiveHeading = () => {
    requestAnimationFrame(() => {
      const heading = activeHeadingRef.current;
      if (!heading) return;
      heading.scrollIntoView({ block: 'nearest' });
      heading.focus({ preventScroll: true });
    });
  };

  const selectStop = (stopId: string, options?: { focusHeading?: boolean }) => {
    const target = stops.find((stop) => stop.id === stopId);
    if (
      target &&
      activeGroup !== 'all' &&
      (target.status === 'in_transit' ||
        target.status === 'planned' ||
        target.status === 'delivered')
    ) {
      setRequestedGroup(target.status);
    }
    setSelectedStateId(stopId);
    if (openFormId && openFormId !== stopId) setOpenFormId(null);
    if (options?.focusHeading) focusActiveHeading();
  };

  const handleGroupChange = (group: StopGroup) => {
    setRequestedGroup(group);
    const nextId = pickStopForGroup(stops, group, selectedStop.id, drafts);
    if (nextId && nextId !== selectedStop.id) {
      setSelectedStateId(nextId);
      setOpenFormId(null);
      if (!wide) focusActiveHeading();
    }
    if (!wide && mobilePane === 'map') setMobilePane('list');
  };

  const openFormFor = (stopId: string) => {
    returnFocusStopRef.current = stopId;
    setOpenFormId(stopId);
    requestAnimationFrame(() => {
      formHeadingRef.current?.focus();
    });
  };

  const closeForm = () => {
    const targetStopId = returnFocusStopRef.current ?? selectedStop.id;
    setOpenFormId(null);
    requestAnimationFrame(() => {
      if (openFormButtonRef.current) {
        openFormButtonRef.current.focus();
        return;
      }
      rowButtonsRef.current.get(targetStopId)?.focus();
    });
  };

  const updateDraft = (stopId: string, patch: Partial<ProofDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [stopId]: { ...(prev[stopId] ?? emptyProofDraft()), ...patch },
    }));
  };

  const clearDraftAndClose = (stopId: string) => {
    setOpenFormId((prev) => (prev === stopId ? null : prev));
    setDrafts((prev) => {
      if (!prev[stopId]) return prev;
      const next = { ...prev };
      delete next[stopId];
      return next;
    });
  };

  const handleOpenFromMapPin = (stopId: string) => {
    cameFromMapPinRef.current = true;
    selectStop(stopId);
    if (!wide) setMobilePane('list');
    focusActiveHeading();
  };

  const handleToggleMobileMap = () => {
    if (mobilePane === 'list') {
      setMobilePane('map');
      if (cameFromMapPinRef.current) {
        cameFromMapPinRef.current = false;
        setMapRestoreKey((key) => key + 1);
      }
    } else {
      setMobilePane('list');
    }
  };

  const progressPct = counts.total ? Math.round((counts.delivered / counts.total) * 100) : 0;
  const actionable = ['planned', 'in_transit'].includes(selectedStop.status);
  const deliveryAddress = selectedStop.deliveryAddress || 'Bàn giao tại vườn';
  const pickupHref =
    selectedStop.farmLat != null && selectedStop.farmLng != null
      ? `https://www.google.com/maps/search/?api=1&query=${selectedStop.farmLat},${selectedStop.farmLng}`
      : selectedStop.farmAddress
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedStop.farmAddress)}`
        : null;
  const deliveryHref = selectedStop.deliveryAddress
    ? 'https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent(selectedStop.deliveryAddress)
    : pickupHref;
  const pickupLink = pickupHref && (
    <a className={runSheetStyles.secondaryLink} href={pickupHref} target="_blank" rel="noreferrer">
      <Icon name="mapPin" /> Chỉ đường lấy hoa
    </a>
  );
  const deliveryLink = deliveryHref && (
    <a
      className={runSheetStyles.secondaryLink}
      href={deliveryHref}
      target="_blank"
      rel="noreferrer"
    >
      <Icon name="navigate" /> Chỉ đường giao
    </a>
  );
  const mapVisible = wide || mobilePane === 'map';
  const groupSelector = distinctGroups > 1 && (
    <div className={runSheetStyles.groupChips} role="group" aria-label="Nhóm điểm giao">
      {counts.inTransit > 0 && (
        <Chip
          selected={activeGroup === 'in_transit'}
          onClick={() => handleGroupChange('in_transit')}
        >
          Đang giao ({counts.inTransit})
        </Chip>
      )}
      {counts.planned > 0 && (
        <Chip selected={activeGroup === 'planned'} onClick={() => handleGroupChange('planned')}>
          Chờ bàn giao ({counts.planned})
        </Chip>
      )}
      {counts.delivered > 0 && (
        <Chip selected={activeGroup === 'delivered'} onClick={() => handleGroupChange('delivered')}>
          Đã bàn giao ({counts.delivered})
        </Chip>
      )}
      <Chip selected={activeGroup === 'all'} onClick={() => handleGroupChange('all')}>
        Cả tuyến ({counts.total})
      </Chip>
    </div>
  );

  return (
    <section className={runSheetStyles.run}>
      <header className={runSheetStyles.summary}>
        <div className={runSheetStyles.summaryTop}>
          <strong className={runSheetStyles.summaryCount}>
            Đã bàn giao {counts.delivered}/{counts.total}
          </strong>
          {!wide && routePoints.length > 0 && (
            <button
              type="button"
              className={`${runSheetStyles.inlineAction} ${runSheetStyles.mobileMapAction}`}
              onClick={handleToggleMobileMap}
            >
              {mobilePane === 'list' ? (
                <>
                  <span>Bản đồ lấy hoa</span>
                  <NortheastArrow />
                </>
              ) : (
                <>
                  <Icon name="arrowLeft" />
                  <span>Danh sách điểm</span>
                </>
              )}
            </button>
          )}
        </div>

        <div
          className={runSheetStyles.segmentTrack}
          style={{ '--stop-count': String(Math.max(1, entries.length)) } as React.CSSProperties}
          role="progressbar"
          aria-label="Tiến độ bàn giao"
          aria-valuemin={0}
          aria-valuemax={counts.total}
          aria-valuenow={counts.delivered}
          aria-valuetext={`${counts.delivered} / ${counts.total} đã bàn giao (${progressPct}%)`}
        >
          {entries.map(({ stop }) => (
            <span
              key={stop.id}
              className={[
                runSheetStyles.segment,
                stop.status === 'delivered'
                  ? runSheetStyles.segmentDone
                  : stop.status === 'in_transit'
                    ? runSheetStyles.segmentTransit
                    : '',
                stop.id === selectedStop.id ? runSheetStyles.segmentSelected : '',
              ]
                .filter(Boolean)
                .join(' ')}
            />
          ))}
        </div>

        <div className={runSheetStyles.summaryHero}>
          <p className={runSheetStyles.summaryHeadline}>{copy.headline}</p>
          <p className={runSheetStyles.summarySubline}>{copy.subline}</p>
        </div>

        {groupSelector}
      </header>

      <div className={runSheetStyles.boardBody}>
        <div
          className={`${runSheetStyles.listColumn} ${
            routePoints.length > 0 && mobilePane === 'map' ? runSheetStyles.hiddenMobile : ''
          }`.trim()}
        >
          <article
            className={runSheetStyles.activeStop}
            aria-labelledby={`active-stop-heading-${selectedStop.id}`}
          >
            <div className={runSheetStyles.activeMeta}>
              <div className={runSheetStyles.activeMetaStart}>
                <span className={runSheetStyles.activeEyebrow}>
                  Điểm {selectedEntry.order} · {selectedStop.orderCode}
                </span>
                <ShipmentStatus value={selectedStop.status} />
              </div>
              <span className={runSheetStyles.activeSlot}>
                {tripDate(selectedStop, today)} · {formatSlotLabel(selectedStop.timeSlot)}
              </span>
            </div>

            <div className={runSheetStyles.activeLead}>
              <h2
                ref={activeHeadingRef}
                id={`active-stop-heading-${selectedStop.id}`}
                tabIndex={-1}
                className={runSheetStyles.activeTitle}
              >
                {selectedStop.farmName}
              </h2>
              <p className={runSheetStyles.activeCaption}>
                {quantityText(selectedStop)} ·{' '}
                {selectedStop.status === 'planned' ? 'Lấy hoa tại' : 'Giao đến'}
              </p>
              <p className={runSheetStyles.activeAddress}>
                {selectedStop.status === 'planned'
                  ? selectedStop.farmAddress || 'Nhận tại nhà vườn'
                  : deliveryAddress}
              </p>
            </div>

            <FactList
              layout="rows"
              items={
                selectedStop.status === 'planned'
                  ? [
                      {
                        label: 'Giao đến',
                        value:
                          selectedStop.deliveryAddress && deliveryHref ? (
                            <a
                              href={deliveryHref}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Chỉ đường giao đến ${deliveryAddress}`}
                            >
                              {deliveryAddress} <NortheastArrow />
                            </a>
                          ) : (
                            deliveryAddress
                          ),
                        wide: true,
                      },
                      { label: 'Người nhận', value: selectedStop.contactName },
                      { label: 'Hạn giao bù', value: replacementDeadline(selectedStop) },
                    ]
                  : selectedStop.status === 'in_transit'
                    ? [
                        {
                          label: 'Lấy hàng',
                          value: pickupHref ? (
                            <a
                              href={pickupHref}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={
                                selectedStop.farmAddress
                                  ? `Chỉ đường lấy hoa tại ${selectedStop.farmAddress}`
                                  : 'Chỉ đường lấy hoa'
                              }
                            >
                              {selectedStop.farmAddress || 'Chỉ đường lấy hoa'} <NortheastArrow />
                            </a>
                          ) : (
                            selectedStop.farmAddress
                          ),
                          wide: true,
                        },
                        { label: 'Người nhận', value: selectedStop.contactName },
                        { label: 'Hạn giao bù', value: replacementDeadline(selectedStop) },
                      ]
                    : [
                        { label: 'Lấy hàng', value: selectedStop.farmAddress, wide: true },
                        {
                          label: 'Đã nhận bởi',
                          value: selectedStop.deliveredAt ? selectedStop.recipientName : null,
                        },
                        {
                          label: 'Nhận lúc',
                          value: selectedStop.deliveredAt
                            ? dateTime(selectedStop.deliveredAt)
                            : null,
                        },
                      ]
              }
            />

            {selectedStop.otp && (
              <p className={runSheetStyles.otp}>
                Mã bàn giao <strong>{selectedStop.otp}</strong>
              </p>
            )}
            <EvidencePhotos photos={selectedStop.photos} label="Ảnh bàn giao" />

            {actionable && (
              <div className={runSheetStyles.stopActions}>
                {selectedStop.blockedReason && <p role="alert">{selectedStop.blockedReason}</p>}
                {!selectedStop.blockedReason &&
                  selectedStop.status === 'planned' &&
                  selectedStop.awaitingBalance && (
                    <p role="status">Chờ khách thanh toán đủ trước khi nhận hoa.</p>
                  )}
                {!selectedStop.blockedReason &&
                  selectedStop.status === 'planned' &&
                  !selectedStop.awaitingBalance && (
                    <div className={runSheetStyles.primaryAction}>
                      <Command
                        primary
                        endpoint={'/api/shipments/' + selectedStop.id + '/dispatch'}
                        label="Nhận hàng và bắt đầu giao"
                        after={() => setRequestedGroup('in_transit')}
                      />
                    </div>
                  )}

                {!selectedStop.blockedReason &&
                  selectedStop.status === 'in_transit' &&
                  !isFormOpen && (
                    <>
                      <button
                        ref={openFormButtonRef}
                        type="button"
                        className={runSheetStyles.openSheetBtn}
                        aria-expanded="false"
                        onClick={() => openFormFor(selectedStop.id)}
                      >
                        <span>Mở phiếu bàn giao</span>
                        <Icon name="arrowRight" />
                      </button>
                      {hasProofDraft(drafts[selectedStop.id]) && (
                        <p className={runSheetStyles.draftNote} role="status">
                          Đã lưu tạm thông tin đang nhập ở điểm này.
                        </p>
                      )}
                    </>
                  )}

                <div className={runSheetStyles.secondaryActions}>
                  {selectedStop.contactPhone && (
                    <a
                      className={runSheetStyles.secondaryLink}
                      href={'tel:' + selectedStop.contactPhone}
                    >
                      <Icon name="phone" /> Gọi người nhận
                    </a>
                  )}
                  {selectedStop.status === 'planned' ? pickupLink : deliveryLink}
                </div>

                {selectedStop.status === 'in_transit' && isFormOpen && (
                  <div className={runSheetStyles.sheetFormWrap}>
                    <div className={runSheetStyles.sheetFormHead}>
                      <h3
                        ref={formHeadingRef}
                        tabIndex={-1}
                        className={runSheetStyles.sheetFormTitle}
                      >
                        Phiếu bàn giao · Điểm {selectedEntry.order}
                      </h3>
                      <Button type="button" tone="quiet" onClick={closeForm}>
                        Đóng phiếu
                      </Button>
                    </div>
                    <ProofForm
                      key={selectedStop.id}
                      item={selectedStop}
                      draft={drafts[selectedStop.id]}
                      onDraftChange={(patch) => updateDraft(selectedStop.id, patch)}
                      onDelivered={() => clearDraftAndClose(selectedStop.id)}
                    />
                    <FailTrip
                      id={selectedStop.id}
                      after={() => clearDraftAndClose(selectedStop.id)}
                    />
                  </div>
                )}
              </div>
            )}
          </article>

          {companions.items.length > 0 && (
            <section
              className={runSheetStyles.otherSection}
              aria-labelledby="shipper-other-stops-heading"
            >
              <div className={runSheetStyles.otherHead}>
                <h2 id="shipper-other-stops-heading">
                  {companions.mode === 'all' ? 'Cả tuyến giao hàng' : 'Các điểm khác'}
                </h2>
                {wide && activeGroup !== 'all' && counts.total > companions.items.length + 1 ? (
                  <button
                    type="button"
                    className={runSheetStyles.inlineAction}
                    onClick={() => handleGroupChange('all')}
                  >
                    <span>Cả tuyến</span>
                    <NortheastArrow />
                  </button>
                ) : activeGroup === 'all' && distinctGroups > 1 && defaultGroup !== 'all' ? (
                  <button
                    type="button"
                    className={runSheetStyles.inlineAction}
                    onClick={() => handleGroupChange(defaultGroup)}
                  >
                    <span>Nhóm ưu tiên</span>
                  </button>
                ) : null}
              </div>

              <ol className={runSheetStyles.otherList} role="list">
                {companions.items.map((entry) => {
                  const isCurrent = entry.stop.id === selectedStop.id;
                  const stopHasDraft = hasProofDraft(drafts[entry.stop.id]);
                  return (
                    <li key={entry.stop.id} className={runSheetStyles.otherItem}>
                      <button
                        ref={(node) => {
                          if (node) rowButtonsRef.current.set(entry.stop.id, node);
                          else rowButtonsRef.current.delete(entry.stop.id);
                        }}
                        type="button"
                        aria-current={isCurrent ? 'true' : undefined}
                        className={`${runSheetStyles.otherRow} ${
                          isCurrent ? runSheetStyles.otherRowCurrent : ''
                        }`.trim()}
                        onClick={() => selectStop(entry.stop.id, { focusHeading: true })}
                      >
                        <span
                          className={[
                            runSheetStyles.otherNumber,
                            entry.stop.status === 'delivered'
                              ? runSheetStyles.otherNumberDone
                              : entry.stop.status === 'in_transit'
                                ? runSheetStyles.otherNumberTransit
                                : '',
                            isCurrent ? runSheetStyles.otherNumberCurrent : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          {entry.order}
                        </span>
                        <span className={runSheetStyles.otherText}>
                          <span className={runSheetStyles.otherTitleRow}>
                            <strong>{entry.stop.farmName}</strong>
                            {stopHasDraft && (
                              <span className={runSheetStyles.draftBadge}>Nháp</span>
                            )}
                            {companions.mode !== 'group' && (
                              <ShipmentStatus value={entry.stop.status} />
                            )}
                          </span>
                          <span className={runSheetStyles.otherMeta}>
                            {tripDate(entry.stop, today)} · {formatSlotLabel(entry.stop.timeSlot)} ·{' '}
                            {shortStopPlace(entry.stop)}
                          </span>
                        </span>
                        {isCurrent ? (
                          <span className={runSheetStyles.currentTag}>Đang xem</span>
                        ) : (
                          <span className={runSheetStyles.otherChevron} aria-hidden="true">
                            <Icon name="arrowRight" />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>

        {routePoints.length > 0 && (
          <div
            id="ban-do-tuyen"
            className={`${runSheetStyles.mapSection} ${
              mobilePane === 'list' ? runSheetStyles.hiddenMobile : ''
            }`.trim()}
          >
            <ShipperRouteMap
              stops={routePoints}
              selectedId={selectedStop.id}
              visible={mapVisible}
              restoreFocusKey={mapRestoreKey}
              onSelectStop={(stopId) => selectStop(stopId)}
              onOpenStop={handleOpenFromMapPin}
            />
          </div>
        )}
      </div>
    </section>
  );
}

/** Ban quản lý chỉ theo dõi: danh sách gọn, lọc theo trạng thái; ảnh bàn giao xem ở trang đơn. */
function CoordinatorList({ rows }: { rows: Shipment[] }) {
  const { params, setParams } = useListParams();
  const selected = params.get('trang-thai') ?? '';
  const shown = rows.filter((row) => !selected || row.status === selected).sort(byProgress);
  return (
    <section className={workspace.panel}>
      <h2 data-list-title>Danh sách chuyến</h2>
      <ListFilters
        statuses={status}
        initialStatus={selected}
        chips={
          selected
            ? [
                {
                  key: 'status',
                  label: `Trạng thái: ${status[selected] ?? selected}`,
                  onRemove: () => setParams({}),
                },
              ]
            : []
        }
        onClear={() => setParams({})}
        onFilter={(values, options) => {
          const next = String(values.get('status') ?? '');
          const search = new URLSearchParams(params);
          search.delete(PAST_TRIPS_PAGE_PARAM);
          if (next) search.set('trang-thai', next);
          else search.delete('trang-thai');
          setParams(search, options);
        }}
      />
      <DataTable
        key={selected}
        label="Danh sách chuyến giao"
        rows={shown}
        rowKey={(item) => item.id}
        rowHref={(item) => coordinatorOrderHref(item.orderId)}
        emptyTitle="Không có chuyến ở trạng thái này"
        columns={[
          {
            key: 'trip',
            header: 'Đơn và nhà vườn',
            title: true,
            cell: (item) => (
              <>
                {item.orderCode}
                <span className={workspace.tableMeta}>{item.farmName}</span>
              </>
            ),
          },
          {
            key: 'mode',
            header: 'Hình thức',
            cell: (item) => (
              <div>
                {item.replacementDisputeId ? 'Chuyến giao bù' : modes[item.mode]}
                {item.manifestCode && (
                  <span className={workspace.tableMeta}>
                    Bảng kê {item.manifestCode.slice(0, 8).toUpperCase()}
                  </span>
                )}
              </div>
            ),
          },
          {
            key: 'slot',
            header: 'Khung giờ',
            nowrap: true,
            cell: (item) => (
              <>
                {tripDate(item)}
                <br />
                {item.timeSlot}
              </>
            ),
          },
          { key: 'qty', header: 'Số lượng', numeric: true, cell: quantityText },
          {
            key: 'address',
            header: 'Địa điểm',
            cell: (item) => item.deliveryAddress || 'Bàn giao tại vườn',
          },
          {
            key: 'status',
            header: 'Trạng thái',
            bare: true,
            cell: (item) => (
              <div>
                <ShipmentStatus value={item.status} />
                {item.otp && <span className={workspace.tableMeta}>Mã nhận hàng {item.otp}</span>}
                {item.blockedReason && (
                  <span className={workspace.tableMeta}>{item.blockedReason}</span>
                )}
                {item.deliveredAt && (
                  <span className={workspace.tableMeta}>
                    {item.recipientName}, {dateTime(item.deliveredAt)}
                  </span>
                )}
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}

export function OrderShipments({ orderId, farm }: { orderId: string; farm?: boolean }) {
  const query = useWorkspaceQuery<Shipment[]>(`/api/orders/${orderId}/shipments`);
  return (
    <section className={workspace.panel} id="lich-giao">
      <h2>Lịch giao và ảnh bàn giao</h2>
      <QueryContent query={query}>
        {(rows) =>
          rows.length ? (
            <ShipmentCards rows={rows} role={farm ? 'member' : undefined} />
          ) : (
            <Empty title="Chưa lập chuyến giao">{null}</Empty>
          )
        }
      </QueryContent>
    </section>
  );
}

function ShipmentCards({
  rows,
  role,
  rememberReturn = false,
}: {
  rows: Shipment[];
  role?: User['role'];
  rememberReturn?: boolean;
}) {
  const farm = role === 'member';
  const location = useLocation();
  const navigationType = useNavigationType();
  const containerRef = useRef<HTMLDivElement>(null);
  const isReturning =
    navigationType === 'POP' ||
    Boolean((location.state as { returnToList?: boolean } | null)?.returnToList);
  const [savedReturn] = useState<SavedCurrentReturn | null>(() =>
    rememberReturn && isReturning ? readSavedCurrentReturn() : null,
  );
  const [selected, setSelected] = useState<string | null | undefined>(() =>
    savedReturn
      ? savedReturn.expandedId
      : location.hash.startsWith('#chuyen-')
        ? location.hash.slice(8)
        : undefined,
  );
  const actionable = rows.filter((row) => row.mode === 'pickup' || row.mode === 'farm_delivery');
  const initial =
    actionable.find((row) => row.status === 'in_transit') ??
    actionable.find((row) => row.status === 'planned') ??
    rows[0];
  const expanded =
    selected === null || rows.some((row) => row.id === selected) ? selected : initial?.id;

  useEffect(() => {
    if (!rememberReturn) return;
    if (!savedReturn) {
      writeSavedCurrentReturn(null);
      return;
    }
    if (!rows.length) return;
    writeSavedCurrentReturn(null);
    const frame = requestAnimationFrame(() => {
      const host = containerRef.current;
      if (!host) return;
      const cards = host.querySelectorAll<HTMLElement>('[data-current-trip]');
      for (const card of cards) {
        if (card.getAttribute('data-current-trip') !== savedReturn.tripId) continue;
        card.scrollIntoView({ block: 'center', behavior: 'instant' });
        card.querySelector<HTMLAnchorElement>('a')?.focus({ preventScroll: true });
        break;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [rememberReturn, savedReturn, rows.length]);

  const groups = new Map<string, Shipment[]>();
  for (const row of rows) {
    const key = row.manifestCode ?? row.id;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return (
    <div ref={containerRef} className={shipmentStyles.groups}>
      {[...groups].map(([key, group]) => (
        // Chỉ bảng kê xe lạnh là một nhóm có khung; chuyến lẻ không cần thêm lớp hộp.
        <section className={shipmentStyles.group} key={key}>
          {group[0]?.manifestCode && <h3>Bảng kê xe lạnh · {key.slice(0, 8).toUpperCase()}</h3>}
          <div className={`${styles.cards} ${shipmentStyles.list}`}>
            {group.map((item) => (
              <ShipmentCard
                key={item.id}
                item={item}
                role={role}
                rememberReturn={rememberReturn}
                expandedId={expanded ?? null}
                open={!farm || rows.length === 1 || expanded === item.id}
                toggle={
                  farm && rows.length > 1
                    ? () => setSelected(expanded === item.id ? null : item.id)
                    : undefined
                }
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ShipmentCard({
  item,
  role,
  open,
  toggle,
  rememberReturn = false,
  expandedId = null,
}: {
  item: Shipment;
  role?: User['role'];
  open: boolean;
  toggle?: (() => void) | undefined;
  rememberReturn?: boolean;
  expandedId?: string | null;
}) {
  const detailsId = useId();
  const actor = useSession().data?.user?.role;
  const coordinator = !!actor && (COORDINATOR_ROLES as readonly string[]).includes(actor);
  const canDeliver =
    role === 'shipper' || (role === 'member' && ['pickup', 'farm_delivery'].includes(item.mode));
  const canCancel =
    item.status === 'planned' &&
    !item.replacementDisputeId &&
    (coordinator || (role === 'member' && canDeliver));
  return (
    <article
      className={`${styles.card} ${shipmentStyles.card}`}
      id={'chuyen-' + item.id}
      tabIndex={-1}
      data-current-trip={rememberReturn ? item.id : undefined}
    >
      <header className={shipmentStyles.head}>
        <h3>
          {role === 'member' ? (
            <Link
              to={farmPastOrderHref(item.orderId)}
              state={rememberReturn ? createFarmCurrentTripsReturnState() : undefined}
              onClick={
                rememberReturn
                  ? (event) => {
                      if (
                        event.defaultPrevented ||
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      ) {
                        return;
                      }
                      writeSavedPastReturn(null);
                      writeSavedCurrentReturn({ tripId: item.id, expandedId });
                    }
                  : undefined
              }
            >
              {item.orderCode}
            </Link>
          ) : (
            item.orderCode
          )}{' '}
          · {item.farmName}
        </h3>
        <ShipmentStatus value={item.status} />
      </header>
      {toggle && (
        <button
          type="button"
          className={shipmentStyles.expand}
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={toggle}
        >
          <span>
            {tripDate(item)} · {item.timeSlot} · {quantityText(item)}
          </span>
          <span>{open ? 'Thu gọn' : 'Mở chuyến'}</span>
        </button>
      )}
      {/* Giữ nguyên biểu mẫu và ảnh đang chọn khi người giao cần đối chiếu chuyến khác. */}
      <div className={shipmentStyles.detail} hidden={!open} id={detailsId}>
        <div className={shipmentStyles.body}>
          <FactList
            min="6.5rem"
            items={[
              {
                label: 'Hình thức',
                value: item.replacementDisputeId ? 'Chuyến giao bù' : modes[item.mode],
              },
              { label: 'Ngày hẹn', value: !toggle ? tripDate(item) : null },
              { label: 'Khung giờ', value: !toggle ? item.timeSlot : null },
              { label: 'Đã thống nhất', value: item.changeNote, wide: true },
              { label: 'Số lượng', value: !toggle ? quantityText(item) : null },
              {
                label: 'Địa điểm',
                value: item.deliveryAddress || 'Bàn giao tại vườn',
                wide: (item.deliveryAddress?.length ?? 0) > 32,
              },
              {
                label: 'Mã nhận hàng',
                value: item.otp && <strong className={shipmentStyles.otp}>{item.otp}</strong>,
              },
              { label: 'Người nhận', value: item.deliveredAt ? item.recipientName : null },
              { label: 'Nhận lúc', value: item.deliveredAt ? dateTime(item.deliveredAt) : null },
              { label: 'Hạn giao bù', value: replacementDeadline(item) },
            ]}
          />
          {item.photos.length > 0 && (
            <section className={shipmentStyles.photos}>
              <h4>Ảnh bàn giao</h4>
              <EvidencePhotos photos={item.photos} label="Ảnh bàn giao" />
            </section>
          )}
        </div>
        {item.blockedReason && <p role="alert">{item.blockedReason}</p>}
        {!item.blockedReason && item.awaitingBalance && (
          <p role="status">Chờ khách thanh toán đủ trước khi bàn giao.</p>
        )}
        {canDeliver &&
          !item.blockedReason &&
          item.status === 'planned' &&
          !item.awaitingBalance && (
            <Command
              primary
              endpoint={`/api/shipments/${item.id}/dispatch`}
              label={
                item.mode === 'pickup' ? 'Sẵn sàng cho khách nhận' : 'Nhận hàng và bắt đầu giao'
              }
            />
          )}
        {canDeliver && !item.blockedReason && item.status === 'in_transit' && (
          <ProofForm item={item} />
        )}
        {(canDeliver || coordinator) && item.status === 'in_transit' && (
          <Disclosure summary="Có sự cố giao hàng">
            <p>Chỉ báo giao không thành công khi không thể bàn giao. Chuyến sẽ chờ giao lại.</p>
            <FailTrip id={item.id} />
          </Disclosure>
        )}
        {canCancel && (
          <Command
            danger
            reason="required"
            reasonField={{ ...reasonField, label: 'Lý do hủy chuyến' }}
            endpoint={`/api/shipments/${item.id}/cancel`}
            label="Hủy chuyến"
            confirm="Chuyến bị hủy và không mở lại được; số lượng này có thể lập chuyến khác. Không phát sinh hoàn tiền."
          />
        )}
      </div>
    </article>
  );
}

function ProofForm({
  item,
  draft,
  onDraftChange,
  onDelivered,
}: {
  item: Shipment;
  draft?: ProofDraft;
  onDraftChange?: (patch: Partial<ProofDraft>) => void;
  onDelivered?: () => void;
}) {
  const [confirmation, setConfirmation] = useState<{
    form: HTMLFormElement;
    data: FormData;
  } | null>(null);
  const photoFieldId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const restoredRef = useRef(false);
  const [localUploadCount, setLocalUploadCount] = useState(0);
  const uploadedCount = draft?.uploadedCount ?? localUploadCount;

  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const savedFiles = draft?.files;
    if (!savedFiles?.length || !fileInputRef.current || typeof DataTransfer === 'undefined') return;
    const transfer = new DataTransfer();
    for (const file of savedFiles) transfer.items.add(file);
    fileInputRef.current.files = transfer.files;
    fileInputRef.current.dispatchEvent(new Event('change', { bubbles: true }));
  }, [draft?.files]);

  const write = useWrite(
    async (values: FormData) => {
      const files = evidenceFiles(values, 'photos');
      if (files.length > 0) {
        await uploadEvidence('shipment-pod', item.id, files);
        setLocalUploadCount((count) => count + files.length);
        onDraftChange?.({ files: [], uploadedCount: (draft?.uploadedCount ?? 0) + files.length });
      }
      return deliverShipment(item.id, {
        recipientName: String(values.get('recipientName')).trim(),
        otp: values.get('otp'),
        podNotes: String(values.get('podNotes')).trim(),
      });
    },
    () => {
      onDelivered?.();
      notify.success('Đã xác nhận bàn giao');
    },
  );

  const syncFormDraft = (form: HTMLFormElement) => {
    if (!onDraftChange) return;
    const values = new FormData(form);
    onDraftChange({
      recipientName: String(values.get('recipientName') ?? ''),
      otp: String(values.get('otp') ?? ''),
      podNotes: String(values.get('podNotes') ?? ''),
    });
  };

  return (
    <form
      onInput={(event) => syncFormDraft(event.currentTarget)}
      onChange={(event) => syncFormDraft(event.currentTarget)}
      onSubmit={(event) => {
        event.preventDefault();
        setConfirmation({ form: event.currentTarget, data: new FormData(event.currentTarget) });
      }}
    >
      {confirmation && (
        <ConfirmDialog
          open
          title="Xác nhận bàn giao"
          confirmLabel="Ghi nhận đã giao"
          busy={write.isPending}
          onClose={() => setConfirmation(null)}
          onConfirm={() => {
            write.run(confirmation.form, confirmation.data);
            setConfirmation(null);
          }}
        >
          <p>
            Đơn {item.orderCode} · {quantityText(item)} ·{' '}
            {String(confirmation.data.get('recipientName'))}
          </p>
          <p>
            Chỉ xác nhận khi khách đã nhận hoa. Ảnh và thông tin bàn giao được lưu làm bằng chứng.
            Khi giao xong, khách có 48 giờ kiểm nhận.
          </p>
        </ConfirmDialog>
      )}
      <Field name={photoFieldId} label="Ảnh bàn giao" hint="Tối đa 5 ảnh JPG, PNG hoặc WebP.">
        <FilePicker
          id={photoFieldId}
          name="photos"
          key={localUploadCount}
          inputRef={fileInputRef}
          accept="image/jpeg,image/png,image/webp"
          multiple
          cameraCapture
          required={!item.photos.length && uploadedCount === 0}
          aria-describedby={photoFieldId + '-hint'}
          onChange={(event) => {
            onDraftChange?.({ files: Array.from(event.currentTarget.files ?? []) });
          }}
        />
      </Field>
      <div className={shipmentStyles.pair}>
        <Control
          name="recipientName"
          label="Tên người nhận"
          autoComplete="name"
          defaultValue={draft?.recipientName}
          errors={write.fields}
          required
        />
        <Control
          name="otp"
          label="Mã nhận hàng (4 số)"
          inputMode="numeric"
          autoComplete="one-time-code"
          minLength={4}
          maxLength={4}
          defaultValue={draft?.otp}
          errors={write.fields}
          required
        />
      </div>
      <Control
        name="podNotes"
        label="Ghi chú bàn giao"
        as="textarea"
        rows={2}
        maxLength={1000}
        defaultValue={draft?.podNotes}
        errors={write.fields}
      />
      <Feedback error={write.error} />
      <Button disabled={write.isPending}>Xác nhận bàn giao</Button>
    </form>
  );
}

function scheduleValues(form: FormData) {
  return {
    timeSlot: form.get('timeSlot'),
    scheduledOn: form.get('scheduledOn'),
    changeNote: form.get('changeNote') || undefined,
    agreedAddress: form.get('agreedAddress') || undefined,
  };
}

function ScheduleFields({
  order,
  mode,
  committed,
  errors,
}: {
  order: OrderDetail;
  mode: string;
  committed: string;
  errors: Record<string, string[]>;
}) {
  const today = vnDay(new Date());
  const [slot, setSlot] = useState(order.deliveryTimeSlot ?? '08:00-11:00');
  const changed = changedDelivery(order, mode, slot);
  return (
    <>
      <p>
        Khách chọn {modes[order.receiveMethod] ?? 'giao tận nơi'}
        {order.deliveryTimeSlot ? ' · ' + order.deliveryTimeSlot : ''}. Vườn hẹn {date(committed)}.
      </p>
      <div className={shipmentStyles.pair}>
        <Control
          type="date"
          name="scheduledOn"
          required
          min={today}
          defaultValue={committed < today ? today : committed}
          label="Ngày hẹn giao"
          errors={errors}
        />
        <Control
          name="timeSlot"
          label="Khung giờ giao"
          as="select"
          value={slot}
          onChange={(e) => setSlot(e.target.value)}
          errors={errors}
        >
          {slots.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </Control>
      </div>
      {changed && (
        <Control
          name="changeNote"
          label="Thỏa thuận thay đổi với khách"
          hint="Ghi cách nhận và giờ mới sau khi khách đã đồng ý. Khách sẽ thấy nội dung này."
          as="textarea"
          required
          minLength={5}
          maxLength={300}
          errors={errors}
        />
      )}
      {mode !== 'pickup' &&
        (order.deliveryAddress ? (
          <p>Giao đến {order.deliveryAddress}</p>
        ) : (
          <Control
            name="agreedAddress"
            label="Địa chỉ đã thống nhất"
            minLength={8}
            maxLength={300}
            errors={errors}
            required
          />
        ))}
    </>
  );
}

export function DropForm({
  part,
  order,
  coordinator = false,
}: {
  part: Allocation;
  order: OrderDetail;
  coordinator?: boolean;
}) {
  const query = useWorkspaceQuery<Shipment[]>(`/api/orders/${order.id}/shipments`);
  if (part.batches.some((b) => b.status === 'revoked'))
    return <p role="alert">Tạm dừng xuất hàng do lô đã bị thu hồi.</p>;
  return (
    <QueryContent query={query}>
      {(rows) => {
        const trips = rows.filter((t) => t.allocationId === part.id);
        const pending = pendingLoad(part, trips, order.unit);
        const active = trips.filter((t) => ['planned', 'in_transit'].includes(t.status));
        const outsourced = ['3pl', 'cooperative_cold_truck'].includes(order.receiveMethod);
        return (
          <>
            {pending.ambiguous ? (
              <>
                <p role="alert">
                  Cần điều phối đối chiếu chuyến cũ theo từng dòng trước khi tiếp tục.
                </p>
                {coordinator &&
                  trips
                    .filter(
                      (t) =>
                        !t.replacementDisputeId &&
                        t.status !== 'cancelled' &&
                        !t.items &&
                        t.plannedQty < part.quantity,
                    )
                    .map((trip) => (
                      <ReconcileTrip key={trip.id} trip={trip} sources={pending.items} />
                    ))}
              </>
            ) : pending.items.length ? (
              <ul className={shipmentStyles.planLines}>
                {pending.items.map((line) => (
                  <li key={line.refId}>
                    <strong>
                      {line.title} · {line.quantity} {line.unit}
                    </strong>
                    <span>
                      Đã giao {line.sent} · Đã xếp {line.reserved} · Còn {line.remaining}{' '}
                      {line.unit}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                Đã giao {pending.delivered} · Đã xếp chuyến {pending.planned} · Còn{' '}
                {pending.remaining} {unitName[order.unit]}
              </p>
            )}
            {!coordinator &&
              active.map((trip) => (
                <p key={trip.id}>
                  <ActionLink tone="secondary" to={`/giao-hang?chuyen=${trip.id}`}>
                    Mở chuyến giao · {tripDate(trip)} · {trip.timeSlot}
                  </ActionLink>
                  {trip.blockedReason ? (
                    <span> {trip.blockedReason}</span>
                  ) : (
                    trip.awaitingBalance && <span> Chờ khách trả phần còn lại.</span>
                  )}
                </p>
              ))}
            {!pending.ambiguous && pending.remaining > 0 && (
              <>
                {!coordinator && outsourced && (
                  <p>
                    Chờ điều phối phân công {modes[order.receiveMethod]?.toLowerCase()}. Chỉ tự giao
                    sau khi thống nhất lại với khách.
                  </p>
                )}
                <Disclosure
                  summary={
                    coordinator
                      ? 'Phân công người giao'
                      : !active.length
                        ? 'Lập chuyến giao'
                        : 'Lập chuyến tiếp theo'
                  }
                >
                  <PlanTrip
                    key={`${part.id}-${pending.remaining}`}
                    part={part}
                    order={order}
                    coordinator={coordinator}
                    pending={pending}
                  />
                </Disclosure>
              </>
            )}
          </>
        );
      }}
    </QueryContent>
  );
}

function ReconcileTrip({
  trip,
  sources,
}: {
  trip: Shipment;
  sources: ReturnType<typeof pendingLoad>['items'];
}) {
  const [draft, setDraft] = useState<{
    items: { refId: string; quantity: number }[];
    reason: string;
  } | null>(null);
  const [error, setError] = useState('');
  const save = useWrite(
    (data: NonNullable<typeof draft>) => reconcileShipment(trip.id, data.items, data.reason),
    () => notify.success('Đã bổ sung chi tiết chuyến. Kiểm tra lại số còn phải giao.'),
  );
  return (
    <Disclosure
      summary={`Đối chiếu chuyến ${trip.id.slice(0, 8)} · ${tripDate(trip)} · ${trip.timeSlot}`}
    >
      <p>
        {status[trip.status]}
        {trip.deliveredAt ? ' · ' + dateTime(trip.deliveredAt) : ''}. Đối chiếu với chứng từ và các
        bên. Tổng đã ghi trên chuyến là {trip.plannedQty}.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const items = sources
            .map((source) => ({
              refId: source.refId,
              quantity: Number(values.get(source.refId)),
            }))
            .filter((i) => i.quantity > 0);
          if (items.reduce((n, i) => n + i.quantity, 0) !== trip.plannedQty) {
            setError(`Tổng theo dòng phải bằng ${trip.plannedQty} như chứng từ chuyến.`);
            return;
          }
          setError('');
          setDraft({ items, reason: String(values.get('reason') ?? '').trim() });
        }}
      >
        {sources
          .filter((s) => s.remaining > 0)
          .map((source) => (
            <Control
              key={source.refId}
              name={source.refId}
              label={`${source.title} (${source.unit})`}
              type="number"
              min={0}
              max={Math.min(source.remaining, trip.plannedQty)}
              required
            />
          ))}
        <Control
          as="textarea"
          name="reason"
          label="Căn cứ đối chiếu"
          minLength={5}
          maxLength={300}
          errors={save.fields}
          required
        />
        {error && <p role="alert">{error}</p>}
        <Feedback error={save.error} />
        <Button busy={save.isPending}>Xem lại số lượng</Button>
        {draft && (
          <ConfirmDialog
            open
            title="Bổ sung chi tiết chuyến cũ"
            confirmLabel="Lưu đối chiếu"
            busy={save.isPending}
            onClose={() => setDraft(null)}
            onConfirm={() => {
              save.mutate(draft);
              setDraft(null);
            }}
          >
            {sources.map((s) => (
              <p key={s.refId}>
                {s.title} · {draft.items.find((i) => i.refId === s.refId)?.quantity ?? 0} {s.unit}
              </p>
            ))}
            <p>{draft.reason}</p>
            <p>
              Chỉ lưu một lần. Các bên sẽ nhận thông báo để kiểm tra. Chưa chốt giao thiếu hoặc hoàn
              tiền ở bước này.
            </p>
          </ConfirmDialog>
        )}
      </form>
    </Disclosure>
  );
}

/** Luồng trực tiếp dùng cùng biểu mẫu lịch và cùng endpoint với giao nhiều đợt. */
export function SingleDropForm({ order, part }: { order: OrderDetail; part: Allocation }) {
  const pending = pendingLoad(part, [], order.unit);
  return (
    <Disclosure
      summary={
        order.receiveMethod === 'pickup'
          ? 'Chuẩn bị cho khách nhận một lần'
          : 'Chuẩn bị giao một chuyến'
      }
    >
      <PlanTrip order={order} part={part} coordinator={false} pending={pending} single />
    </Disclosure>
  );
}

function PlanTrip({
  part,
  order,
  coordinator,
  pending,
  single = false,
}: {
  part: Allocation;
  order: OrderDetail;
  coordinator: boolean;
  pending: ReturnType<typeof pendingLoad>;
  single?: boolean;
}) {
  const [mode, setMode] = useState(
    coordinator ? '3pl' : order.receiveMethod === 'pickup' ? 'pickup' : 'farm_delivery',
  );
  const shippers = useWorkspaceQuery<{ id: string; fullName: string }[]>(
    '/api/admin/shippers',
    coordinator,
  );
  const sources = pending.items.filter((item) => item.remaining > 0);
  const write = useWrite(
    (form: FormData) => {
      const items = single
        ? []
        : sources
            .map((s) => ({ refId: s.refId, quantity: Number(form.get('qty-' + s.refId)) }))
            .filter((i) => i.quantity > 0);
      const plannedQty = single
        ? part.quantity
        : sources.length
          ? items.reduce((n, i) => n + i.quantity, 0)
          : Number(form.get('plannedQty'));
      if (!plannedQty) throw new Error('Nhập số lượng cần giao ở ít nhất một dòng.');
      return createShipment(part.id, {
        mode,
        packBeforePlanning: single || undefined,
        plannedQty,
        ...scheduleValues(form),
        items: items.length ? items : undefined,
        shipperId: form.get('shipperId') || undefined,
      });
    },
    () => notify.success('Đã lập chuyến giao'),
  );
  return (
    <form onSubmit={(e) => write.submit(e, new FormData(e.currentTarget))}>
      {coordinator ? (
        <QueryContent query={shippers}>
          {(rows) => (
            <Control
              as="select"
              name="shipperId"
              label="Người giao hàng"
              errors={write.fields}
              required
            >
              <option value="">Chọn người giao</option>
              {rows.map((person) => (
                <option value={person.id} key={person.id}>
                  {person.fullName}
                </option>
              ))}
            </Control>
          )}
        </QueryContent>
      ) : (
        <Control
          name="mode"
          label="Hình thức giao"
          as="select"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
          errors={write.fields}
        >
          <option value="farm_delivery">Nhà vườn giao</option>
          <option value="pickup">Khách nhận tại vườn</option>
        </Control>
      )}
      <ScheduleFields
        order={order}
        mode={mode}
        committed={part.committedOn}
        errors={write.fields}
      />
      {single ? (
        <>
          <p>
            <strong>Bàn giao toàn bộ phần hàng</strong>
          </p>
          {sources.length ? (
            <ul className={shipmentStyles.planLines}>
              {sources.map((s) => (
                <li key={s.refId}>
                  {s.title} · {s.remaining.toLocaleString('vi-VN')} {s.unit}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {part.quantity.toLocaleString('vi-VN')} {unitName[order.unit]}
            </p>
          )}
          <p>
            Lưu sẽ xác nhận đóng gói và báo lịch cho khách. Chỉ bàn giao khi khách đã thanh toán đủ.
          </p>
        </>
      ) : sources.length ? (
        sources.map((s) => (
          <Control
            key={s.refId}
            name={'qty-' + s.refId}
            label={`${s.title} (${s.unit})`}
            type="number"
            min={sources.length === 1 ? 1 : 0}
            max={s.remaining}
            defaultValue={s.remaining}
            required
          />
        ))
      ) : (
        <Control
          name="plannedQty"
          label="Số lượng chuyến giao"
          type="number"
          min={1}
          max={pending.remaining}
          defaultValue={pending.remaining}
          errors={write.fields}
          required
        />
      )}
      <Feedback error={write.error} />
      <Button busy={write.isPending} disabled={coordinator && !shippers.data?.length}>
        {single ? 'Đóng gói và lập chuyến' : 'Lưu chuyến giao'}
      </Button>
    </form>
  );
}

export function ManifestForm({ order }: { order: OrderDetail }) {
  const user = useSession().data?.user;
  const enabled = !!user && (COORDINATOR_ROLES as readonly string[]).includes(user.role);
  const eligible = order.allocations.filter(
    (part) =>
      part.status === 'packed' &&
      !part.hasOpenShipment &&
      !part.batches.some((b) => b.status === 'revoked'),
  );
  const shippers = useWorkspaceQuery<{ id: string; fullName: string }[]>(
    '/api/admin/shippers',
    enabled && eligible.length > 0,
  );
  const write = useWrite(
    (values: FormData) =>
      createManifest(order.id, {
        ...scheduleValues(values),
        shipperId: values.get('shipperId'),
        allocationIds: values.getAll('allocationIds'),
      }),
    () => notify.success('Đã lập bảng kê xe lạnh và báo người giao'),
  );
  if (!enabled || eligible.length < 2) return null;
  return (
    <section className={workspace.panel}>
      <h2>Bảng kê xe lạnh</h2>
      <QueryContent query={shippers}>
        {(rows) => (
          <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
            <fieldset>
              <legend>Chọn phần hàng đã đóng gói từ ít nhất hai nhà vườn</legend>
              {eligible.map((part) => (
                <label key={part.id} className={styles.row}>
                  <input type="checkbox" name="allocationIds" value={part.id} />
                  {part.artisan?.name} · {quantityLabel([part], order.unit)}
                </label>
              ))}
            </fieldset>
            <ScheduleFields
              order={order}
              mode="cooperative_cold_truck"
              committed={eligible.map((p) => p.committedOn).sort()[0]!}
              errors={write.fields}
            />
            <Control
              name="shipperId"
              label="Người giao hàng"
              as="select"
              errors={write.fields}
              required
            >
              <option value="">Chọn người giao</option>
              {rows.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName}
                </option>
              ))}
            </Control>
            <Feedback error={write.error} />
            <Button busy={write.isPending} disabled={write.isPending || rows.length === 0}>
              Gộp chuyến xe lạnh
            </Button>
          </form>
        )}
      </QueryContent>
    </section>
  );
}
