import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PriceTag } from '../../components/design';
import { Button, Photo, StatusPill, type PillTone } from '../../components/ui';
import { date, dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import { farmAccess, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { EvidenceField, evidenceFiles, vnd } from '../payments/commercial';
import { uploadEvidence } from '../workspace/api';
import { useWorkspaceQuery } from '../workspace/data';
import { Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable, type Column } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  addTourSlot,
  checkInBooking,
  createTourExperience,
  TOUR_BOOKING_STATUS_LABELS,
  TOUR_TYPE_LABELS,
  type FarmTourManageData,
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
        <StatusPill
          status={b.status}
          label={TOUR_BOOKING_STATUS_LABELS[b.status] ?? b.status}
          tone={BOOKING_TONES[b.status] ?? 'neutral'}
        />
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
      <Workspace title="Tham quan & Check-in">
        <FarmTourismContent />
      </Workspace>
    </Protected>
  );
}

function FarmTourismContent() {
  const user = useSession().data?.user;
  const isOwner = farmAccess(user, { owner: true });
  const query = useWorkspaceQuery<FarmTourManageData>('/api/my/tour-experiences');
  return (
    <div className={styles.page}>
      <GateCheckIn />
      {isOwner && (
        <details className={`${styles.panel} ${styles.manageDates}`}>
          <summary>Tạo trải nghiệm tham quan mới</summary>
          <CreateExperienceForm />
        </details>
      )}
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
                      <div className={styles.gallery}>
                        {exp.photos.map((photo, idx) => (
                          <Photo key={photo.id} media={photo} alt={`${exp.title} ${idx + 1}`} />
                        ))}
                      </div>
                    )}
                    {isOwner && <AddSlotForm experienceId={exp.id} />}
                    {exp.slots.length > 0 && (
                      <details className={styles.manageDates}>
                        <summary>Lịch đón khách · {exp.slots.length} khung giờ</summary>
                        <ul className={styles.slotList}>
                          {exp.slots.map((slot) => (
                            <li key={slot.id} className={styles.slotOption}>
                              <span>
                                {date(slot.visitDate)} · {slot.startTime}–{slot.endTime}
                              </span>
                              <span>
                                Đã đặt {slot.bookedGuests}/{slot.maxGuests} (còn {slot.spotsLeft})
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <section className={styles.panel}>
              <h2>Danh sách đặt vé gần đây</h2>
              {!data.bookings.length ? (
                <p className={styles.metaMuted}>Chưa có khách đặt vé.</p>
              ) : (
                <DataTable
                  label="Danh sách đặt vé gần đây"
                  columns={bookingColumns}
                  rows={data.bookings}
                  rowKey={(b) => b.id}
                />
              )}
            </section>
          </>
        )}
      </QueryContent>
    </div>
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
    <section className={styles.panel} aria-labelledby="checkin-heading">
      <h2 id="checkin-heading">Soát vé QR tại cổng vườn</h2>
      <div className={styles.row}>
        <Button type="button" tone="secondary" onClick={() => setCameraOn((v) => !v)}>
          {cameraOn ? 'Tắt camera' : 'Quét QR bằng camera'}
        </Button>
      </div>
      {cameraMessage && <p className={styles.metaMuted}>{cameraMessage}</p>}
      {cameraOn && <video ref={videoRef} className={styles.scannerVideo} muted playsInline />}
      <form
        className={styles.row}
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

function CreateExperienceForm() {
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
    () => notify.success('Đã tạo trải nghiệm mới'),
  );

  return (
    <div>
      <form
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
        <Button type="submit" busy={create.isPending}>
          Tạo trải nghiệm
        </Button>
      </form>
    </div>
  );
}

function AddSlotForm({ experienceId }: { experienceId: string }) {
  const write = useWrite((values: FormData) =>
    addTourSlot(experienceId, {
      visitDate: String(values.get('visitDate') ?? ''),
      startTime: String(values.get('startTime') ?? ''),
      endTime: String(values.get('endTime') ?? ''),
      maxGuests: Number(values.get('maxGuests') || 10),
    }),
  );
  return (
    <form
      className={styles.row}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <Control name="visitDate" errors={write.fields} label="Ngày đón khách" type="date" required />
      <Control
        name="startTime"
        errors={write.fields}
        label="Bắt đầu"
        placeholder="09:00"
        required
      />
      <Control name="endTime" errors={write.fields} label="Kết thúc" placeholder="11:00" required />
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
      <Button type="submit" tone="secondary" busy={write.isPending}>
        Thêm khung giờ
      </Button>
      <Feedback error={write.error} />
    </form>
  );
}
