import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PriceTag } from '../../components/design';
import { Disclosure } from '../../components/disclosure';
import { Drawer } from '../../components/drawer';
import { Icon } from '../../components/icons';
import { Button, Notice, Photo, StatusPill, type PillTone } from '../../components/ui';
import { date, dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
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
  TOUR_BOOKING_STATUS_LABELS,
  TOUR_TYPE_LABELS,
  type FarmTourManageData,
  type ManagedTourSlot,
  type TourType,
} from './api';
import styles from './tourism.module.css';

type ManagedBooking = FarmTourManageData['bookings'][number];

const BOOKING_TONES: Record<string, PillTone> = {
  pending_payment: 'warn',
  confirmed: 'info',
  checked_in: 'success',
  completed: 'success',
  cancelled: 'danger',
  no_show: 'neutral',
};

/** Cột của bảng đặt vé gần đây: mã và khách là định danh dòng, giờ check-in là dòng phụ dưới trạng thái. */
const bookingColumns: Column<ManagedBooking>[] = [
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
  { key: 'experience', header: 'Trải nghiệm', cell: (b) => b.experienceTitle },
  {
    key: 'when',
    header: 'Ngày & khung giờ',
    nowrap: true,
    cell: (b) => (
      <span className={styles.cellStack}>
        <span>{date(b.visitDate)}</span>
        <small>
          {b.startTime}–{b.endTime}
        </small>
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
        {b.reportedAt && !b.reportResolution ? (
          <>
            <StatusPill status="reported" label="Khách báo không được đón" tone="danger" />
            <small>{b.reportReason}</small>
          </>
        ) : (
          <StatusPill
            status={b.status}
            label={TOUR_BOOKING_STATUS_LABELS[b.status] ?? b.status}
            tone={BOOKING_TONES[b.status] ?? 'neutral'}
          />
        )}
        {b.reportResolution && <small>Ban quản lý: {b.reportNote}</small>}
        {b.checkedInAt && <small>Check-in lúc {dateTime(b.checkedInAt)}</small>}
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
  const query = useWorkspaceQuery<FarmTourManageData>('/api/my/tour-experiences');
  const [creating, setCreating] = useState(false);
  const [slotFor, setSlotFor] = useState<{ id: string; title: string } | null>(null);
  const openReports =
    query.data?.bookings.filter((b) => b.reportedAt && !b.reportResolution).length ?? 0;
  return (
    <Workspace
      title="Tham quan & Check-in"
      actions={
        isOwner ? (
          <Button type="button" onClick={() => setCreating(true)}>
            <Icon name="plus" />
            Tạo trải nghiệm tham quan mới
          </Button>
        ) : undefined
      }
    >
      <DetailLayout asideFirst aside={<GateCheckIn />}>
        <QueryContent
          query={query}
          empty={(data) => !data.experiences.length && !data.bookings.length}
          emptyTitle="Chưa có trải nghiệm tham quan"
        >
          {(data) => (
            <>
              <section className={styles.panel}>
                <h2>Trải nghiệm &amp; lịch đón khách</h2>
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
            </>
          )}
        </QueryContent>
      </DetailLayout>
      {/* Bảng đặt vé nhiều cột nên nằm dưới, dùng hết bề ngang. */}
      {query.data && (
        <section className={`${styles.panel} ${styles.bookings}`}>
          <h2>Danh sách đặt vé gần đây</h2>
          {openReports > 0 && (
            <Notice tone="warning">
              {openReports} vé bị khách báo vườn không đón. Tiền vé tạm giữ chờ Ban quản lý xử lý.
            </Notice>
          )}
          {!query.data.bookings.length ? (
            <p className={styles.metaMuted}>Chưa có khách đặt vé.</p>
          ) : (
            <DataTable
              label="Danh sách đặt vé gần đây"
              columns={bookingColumns}
              rows={query.data.bookings}
              pageSize={15}
              rowKey={(b) => b.id}
            />
          )}
        </section>
      )}
      {creating && <CreateExperienceDrawer onClose={() => setCreating(false)} />}
      {slotFor && <AddSlotDrawer experience={slotFor} onClose={() => setSlotFor(null)} />}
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
    notify.success('Đã check-in khách thành công');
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
        setCameraMessage('Trình duyệt chưa hỗ trợ quét QR tự động. Vui lòng nhập mã vé thủ công.');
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
          placeholder="Mã vé.mã vào vườn"
          hint="Nhập cả chuỗi dưới mã QR của khách trong giờ tham quan."
          required
          onChange={(e) => setCode(e.target.value)}
        />
        <Button type="submit" busy={checkIn.isPending}>
          Xác nhận check-in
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
  experience: { id: string; title: string };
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
      <p>{experience.title}</p>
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
        <Control
          name="startTime"
          errors={write.fields}
          label="Bắt đầu"
          placeholder="09:00"
          required
        />
        <Control
          name="endTime"
          errors={write.fields}
          label="Kết thúc"
          placeholder="11:00"
          required
        />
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
