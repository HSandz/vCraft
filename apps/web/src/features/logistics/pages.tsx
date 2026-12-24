import { useState } from 'react';
import { Disclosure } from '../../components/disclosure';
import { Icon } from '../../components/icons';
import { FactList } from '../../components/fact-list';
import {
  ActionLink,
  Button,
  Empty,
  StatusPill,
  type PillTone,
  Segmented,
} from '../../components/ui';
import { dateTime, unitName, vnDay } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Media } from '../../lib/types';
import { COORDINATOR_ROLES, useSession, type User } from '../auth/api';
import { Protected } from '../auth/pages';
import type { Allocation, OrderDetail } from '../orders/api';
import { EvidenceField, EvidencePhotos, evidenceFiles } from '../payments/commercial';
import styles from '../payments/commercial.module.css';
import { uploadEvidence } from '../workspace/api';
import { ListFilters, useListParams, useWorkspaceQuery } from '../workspace/data';
import { DataTable } from '../workspace/data-table';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import { createManifest, createShipment, deliverShipment } from './api';
import { ShipperRouteMap } from './route-map';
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
  planned: 0,
  in_transit: 1,
  delivered: 2,
  cancelled: 3,
};
const byProgress = (a: Shipment, b: Shipment) =>
  (statusOrder[a.status] ?? 4) - (statusOrder[b.status] ?? 4) ||
  (b.deliveredAt ?? '').localeCompare(a.deliveredAt ?? '') ||
  a.timeSlot.localeCompare(b.timeSlot) ||
  a.orderCode.localeCompare(b.orderCode);
/** Việc của hôm nay: chuyến còn phải làm và chuyến vừa bàn giao trong ngày. Còn lại là lịch sử. */
function splitByDay(rows: Shipment[]) {
  const today = vnDay(new Date());
  const sorted = [...rows].sort(byProgress);
  const isToday = (row: Shipment) =>
    ['planned', 'in_transit'].includes(row.status) ||
    (row.deliveredAt != null && vnDay(row.deliveredAt) === today);
  return { today: sorted.filter(isToday), past: sorted.filter((row) => !isToday(row)) };
}
const quantityText = (item: Shipment) =>
  `${item.plannedQty.toLocaleString('vi-VN')} ${unitName[item.unit ?? ''] ?? 'đơn vị'}`;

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

interface Shipment {
  id: string;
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

function FailTrip({ id }: { id: string }) {
  return (
    <Command
      danger
      reason="required"
      reasonField={{ ...reasonField, label: 'Vì sao giao không thành công?' }}
      endpoint={`/api/shipments/${id}/fail`}
      label="Giao không thành công"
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
function DeliveryBoard() {
  const query = useWorkspaceQuery<Shipment[]>('/api/my/shipments');
  const user = useSession().data?.user;
  const role = user?.role;
  return (
    <Workspace title="Chuyến giao hàng">
      <QueryContent query={query}>
        {(rows) =>
          rows.length ? (
            role === 'shipper' ? (
              <ShipperBoard rows={rows} />
            ) : role && (COORDINATOR_ROLES as readonly string[]).includes(role) ? (
              <CoordinatorList rows={rows} />
            ) : (
              <FarmTrips rows={rows} role={role} />
            )
          ) : (
            <Empty title="Chưa có chuyến được phân công">{null}</Empty>
          )
        }
      </QueryContent>
    </Workspace>
  );
}

/** Nhà vườn: chuyến hôm nay là thẻ thao tác, chuyến các ngày trước là bảng tra cứu. */
function FarmTrips({ rows, role }: { rows: Shipment[]; role?: User['role'] }) {
  const { today, past } = splitByDay(rows);
  return (
    <>
      {(today.length > 0 || !past.length) && (
        <section className={workspace.panel}>
          <h2>Danh sách chuyến</h2>
          <ShipmentCards rows={today} role={role} />
        </section>
      )}
      <PastTrips rows={past} orderHref={(item) => `/quan-ly/don-hang/${item.orderId}`} />
    </>
  );
}

function PastTrips({
  rows,
  orderHref,
}: {
  rows: Shipment[];
  orderHref?: (item: Shipment) => string;
}) {
  if (!rows.length) return null;
  return (
    <section className={workspace.panel}>
      <h2>Chuyến các ngày trước</h2>
      <DataTable
        label="Chuyến các ngày trước"
        rows={rows}
        pageSize={10}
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
                <span className={workspace.tableMeta}>{item.farmName}</span>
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
    </section>
  );
}

/** Người giao hàng: tuyến của hôm nay ở trên, các chuyến đã xong từ trước ở dưới. */
function ShipperBoard({ rows }: { rows: Shipment[] }) {
  const { today, past } = splitByDay(rows);
  return (
    <>
      {today.length > 0 ? (
        <ShipperRunSheet stops={today} />
      ) : (
        <Empty title="Hôm nay chưa có điểm giao">
          Chuyến mới sẽ hiện ở đây ngay khi được phân công.
        </Empty>
      )}
      <PastTrips rows={past} />
    </>
  );
}

function ShipperRunSheet({ stops }: { stops: Shipment[] }) {
  const [mobilePane, setMobilePane] = useState<'map' | 'list'>('list');
  const active = stops.filter((stop) => ['planned', 'in_transit'].includes(stop.status)).length;
  const completed = stops.length - active;
  const progressPct = stops.length ? Math.round((completed / stops.length) * 100) : 0;
  const routePoints = stops.flatMap((stop, idx) =>
    stop.farmLat != null && stop.farmLng != null
      ? [
          {
            id: stop.id,
            order: idx + 1,
            farmName: stop.farmName,
            orderCode: stop.orderCode,
            timeSlot: stop.timeSlot,
            status: stop.status,
            lat: stop.farmLat,
            lng: stop.farmLng,
          },
        ]
      : [],
  );
  return (
    <section className={runSheetStyles.run}>
      <header className={runSheetStyles.progress}>
        <div className={runSheetStyles.progressHead}>
          <strong>{active ? `${active} điểm còn lại` : 'Đã hoàn tất chuyến'}</strong>
          <span className={runSheetStyles.progressLabel}>
            {completed} / {stops.length} đã bàn giao ({progressPct}%)
          </span>
        </div>
        <div
          className={runSheetStyles.progressTrack}
          role="progressbar"
          aria-label="Tiến độ bàn giao"
          aria-valuemin={0}
          aria-valuemax={stops.length}
          aria-valuenow={completed}
          aria-valuetext={`${completed} / ${stops.length} đã bàn giao`}
        >
          <div className={runSheetStyles.progressFill} style={{ width: `${progressPct}%` }} />
        </div>
      </header>

      {routePoints.length > 0 && (
        <div className={runSheetStyles.mobileToggle}>
          <Segmented
            label="Chế độ xem trên điện thoại"
            value={mobilePane}
            options={[
              { value: 'list', label: `Danh sách (${stops.length})` },
              { value: 'map', label: `Bản đồ (${routePoints.length})` },
            ]}
            onChange={(value) => setMobilePane(value as 'map' | 'list')}
          />
        </div>
      )}

      <div className={runSheetStyles.boardBody}>
        <ol
          className={`${runSheetStyles.stops} ${
            routePoints.length > 0 && mobilePane === 'map' ? runSheetStyles.hiddenMobile : ''
          }`.trim()}
          aria-label="Các điểm giao theo thứ tự"
        >
          {stops.map((item, index) => {
            const actionable = ['planned', 'in_transit'].includes(item.status);
            const address = item.deliveryAddress || 'Bàn giao tại vườn';
            const mapHref =
              'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address);
            const pickupHref =
              item.farmLat != null && item.farmLng != null
                ? `https://www.google.com/maps/search/?api=1&query=${item.farmLat},${item.farmLng}`
                : item.farmAddress
                  ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.farmAddress)}`
                  : null;
            return (
              <li key={item.id} className={runSheetStyles.stop}>
                <div className={runSheetStyles.stopHead}>
                  <span className={runSheetStyles.stopNumber}>{index + 1}</span>
                  <div>
                    <h2>{item.farmName}</h2>
                    <p>
                      {item.orderCode} · {item.timeSlot}
                    </p>
                  </div>
                  <ShipmentStatus value={item.status} className={runSheetStyles.state} />
                </div>
                <FactList
                  layout="rows"
                  items={[
                    { label: 'Lấy hàng', value: item.farmAddress, wide: true },
                    { label: 'Giao đến', value: address, wide: true },
                    { label: 'Số lượng', value: quantityText(item) },
                    { label: 'Người nhận', value: item.contactName },
                    {
                      label: 'Đã nhận bởi',
                      value: item.deliveredAt ? item.recipientName : null,
                    },
                    {
                      label: 'Nhận lúc',
                      value: item.deliveredAt ? dateTime(item.deliveredAt) : null,
                    },
                    { label: 'Hạn giao bù', value: replacementDeadline(item) },
                  ]}
                />
                {item.otp && (
                  <p className={runSheetStyles.otp}>
                    Mã bàn giao <strong>{item.otp}</strong>
                  </p>
                )}
                <EvidencePhotos photos={item.photos} label="Ảnh bàn giao" />
                {actionable && (
                  <div className={runSheetStyles.stopActions}>
                    {item.status === 'planned' && (
                      <div className={runSheetStyles.primaryAction}>
                        <Command
                          primary
                          endpoint={'/api/shipments/' + item.id + '/dispatch'}
                          label="Nhận hàng và bắt đầu giao"
                        />
                      </div>
                    )}
                    {item.status === 'in_transit' && (
                      <>
                        <ProofForm item={item} />
                        <FailTrip id={item.id} />
                      </>
                    )}
                    <div className={runSheetStyles.secondaryActions}>
                      {item.contactPhone && (
                        <a
                          className={runSheetStyles.secondaryLink}
                          href={'tel:' + item.contactPhone}
                        >
                          <Icon name="phone" /> Gọi người nhận
                        </a>
                      )}
                      {pickupHref && (
                        <a
                          className={runSheetStyles.secondaryLink}
                          href={pickupHref}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Icon name="mapPin" /> Chỉ đường lấy hoa
                        </a>
                      )}
                      <a
                        className={runSheetStyles.secondaryLink}
                        href={mapHref}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icon name="navigate" /> Chỉ đường giao
                      </a>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {routePoints.length > 0 && (
          <div
            id="ban-do-tuyen"
            className={`${runSheetStyles.mapSection} ${
              mobilePane === 'list' ? runSheetStyles.hiddenMobile : ''
            }`.trim()}
          >
            <ShipperRouteMap stops={routePoints} />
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
          setParams(next ? { 'trang-thai': next } : {}, options);
        }}
      />
      <DataTable
        key={selected}
        label="Danh sách chuyến giao"
        pageSize={20}
        rows={shown}
        rowKey={(item) => item.id}
        rowHref={(item) => `/quan-tri/don-hang/${item.orderId}`}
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
          { key: 'slot', header: 'Khung giờ', nowrap: true, cell: (item) => item.timeSlot },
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

export function OrderShipments({ orderId }: { orderId: string }) {
  const query = useWorkspaceQuery<Shipment[]>(`/api/orders/${orderId}/shipments`);
  return (
    <section className={workspace.panel}>
      <h2>Lịch giao và ảnh bàn giao</h2>
      <QueryContent query={query}>
        {(rows) =>
          rows.length ? (
            <ShipmentCards rows={rows} />
          ) : (
            <Empty title="Chưa lập chuyến giao">{null}</Empty>
          )
        }
      </QueryContent>
    </section>
  );
}

function ShipmentCards({ rows, role }: { rows: Shipment[]; role?: User['role'] }) {
  const groups = new Map<string, Shipment[]>();
  for (const row of rows) {
    const key = row.manifestCode ?? row.id;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return (
    <div className={shipmentStyles.groups}>
      {[...groups].map(([key, group]) => (
        // Chỉ bảng kê xe lạnh là một nhóm có khung; chuyến lẻ không cần thêm lớp hộp.
        <section className={shipmentStyles.group} key={key}>
          {group[0]?.manifestCode && <h3>Bảng kê xe lạnh · {key.slice(0, 8).toUpperCase()}</h3>}
          <div className={`${styles.cards} ${shipmentStyles.list}`}>
            {group.map((item) => (
              <ShipmentCard key={item.id} item={item} role={role} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ShipmentCard({ item, role }: { item: Shipment; role?: User['role'] }) {
  const actor = useSession().data?.user?.role;
  const coordinator = !!actor && (COORDINATOR_ROLES as readonly string[]).includes(actor);
  const canDeliver =
    role === 'shipper' || (role === 'member' && ['pickup', 'farm_delivery'].includes(item.mode));
  const canCancel =
    item.status === 'planned' &&
    !item.replacementDisputeId &&
    (coordinator || (role === 'member' && canDeliver));
  return (
    <article className={`${styles.card} ${shipmentStyles.card}`}>
      <header className={shipmentStyles.head}>
        <h3>
          {item.orderCode} · {item.farmName}
        </h3>
        <ShipmentStatus value={item.status} />
      </header>
      <div className={shipmentStyles.body}>
        <FactList
          min="6.5rem"
          items={[
            {
              label: 'Hình thức',
              value: item.replacementDisputeId ? 'Chuyến giao bù' : modes[item.mode],
            },
            { label: 'Khung giờ', value: item.timeSlot },
            { label: 'Số lượng', value: quantityText(item) },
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
      {canDeliver && item.status === 'planned' && (
        <Command
          primary
          endpoint={`/api/shipments/${item.id}/dispatch`}
          label="Nhận hàng và bắt đầu giao"
        />
      )}
      {canDeliver && item.status === 'in_transit' && <ProofForm item={item} />}
      {(canDeliver || coordinator) && item.status === 'in_transit' && <FailTrip id={item.id} />}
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
    </article>
  );
}
function ProofForm({ item }: { item: Shipment }) {
  const [uploadCount, setUploadCount] = useState(0);
  const write = useWrite(
    async (values: FormData) => {
      const files = evidenceFiles(values, 'photos');
      if (files.length > 0) {
        await uploadEvidence('shipment-pod', item.id, files);
        setUploadCount((count) => count + 1);
      }
      return deliverShipment(item.id, {
        recipientName: String(values.get('recipientName')).trim(),
        otp: values.get('otp'),
        podNotes: String(values.get('podNotes')).trim(),
      });
    },
    () => notify.success('Đã xác nhận bàn giao'),
  );
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
      <EvidenceField
        name="photos"
        label="Ảnh bàn giao"
        key={uploadCount}
        cameraCapture
        required={!item.photos.length && uploadCount === 0}
        max={5}
      />
      <div className={shipmentStyles.pair}>
        <Control
          name="recipientName"
          label="Tên người nhận"
          autoComplete="name"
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
        errors={write.fields}
      />
      <Feedback error={write.error} />
      <Button disabled={write.isPending}>Xác nhận bàn giao</Button>
    </form>
  );
}

function SlotControl({ errors }: { errors: Record<string, string[]> }) {
  return (
    <Control
      name="timeSlot"
      label="Khung giờ giao"
      as="select"
      defaultValue="08:00-11:00"
      errors={errors}
    >
      {slots.map((slot) => (
        <option key={slot}>{slot}</option>
      ))}
    </Control>
  );
}

export function DropForm({ part }: { part: Allocation }) {
  const write = useWrite(
    (values: FormData) =>
      createShipment(part.id, {
        timeSlot: values.get('timeSlot'),
        mode: values.get('mode'),
        plannedQty: Number(values.get('plannedQty')),
      }),
    () => notify.success('Đã lập chuyến giao'),
  );
  return (
    <Disclosure summary="Lập chuyến giao">
      <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
        <Control name="mode" label="Hình thức giao" as="select" errors={write.fields}>
          <option value="farm_delivery">Nhà vườn giao</option>
          <option value="pickup">Khách nhận tại vườn</option>
        </Control>
        <SlotControl errors={write.fields} />
        <Control
          name="plannedQty"
          label="Số lượng chuyến giao"
          type="number"
          min={1}
          max={part.quantity}
          defaultValue={part.quantity}
          errors={write.fields}
          required
        />
        <Feedback error={write.error} />
        <div className={styles.row}>
          <Button busy={write.isPending} disabled={write.isPending}>
            Lưu chuyến giao
          </Button>
          <ActionLink tone="quiet" to="/giao-hang">
            Mở chuyến giao
          </ActionLink>
        </div>
      </form>
    </Disclosure>
  );
}

export function ManifestForm({ order }: { order: OrderDetail }) {
  const user = useSession().data?.user;
  const enabled = !!user && (COORDINATOR_ROLES as readonly string[]).includes(user.role);
  const eligible = order.allocations.filter((part) => part.status === 'packed');
  const shippers = useWorkspaceQuery<{ id: string; fullName: string }[]>(
    '/api/admin/shippers',
    enabled && eligible.length > 0,
  );
  const write = useWrite(
    (values: FormData) =>
      createManifest(order.id, {
        timeSlot: values.get('timeSlot'),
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
                  {part.artisan?.name} · {part.quantity.toLocaleString('vi-VN')}
                </label>
              ))}
            </fieldset>
            <SlotControl errors={write.fields} />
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
