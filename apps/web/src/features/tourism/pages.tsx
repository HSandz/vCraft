import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { BrandImage } from '../../components/brand-image';
import { InkIllustration, PaperTexture, type InkName } from '../../components/ornament';
import { FactList } from '../../components/fact-list';
import { Ticket } from '../../components/ticket';
import {
  ActionLink,
  Button,
  Empty,
  ErrorState,
  Loading,
  Notice,
  Photo,
  StatusPill,
} from '../../components/ui';
import { date, dateTime, dayTimeInVietnam } from '../../lib/format';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { simulatePayment } from '../payments/api';
import { vnd } from '../payments/commercial';
import {
  SandboxSimulateButton,
  SepayTransferPanel,
  usePaymentMethods,
} from '../payments/sepay-transfer';
import { ReviewForm } from '../reviews/components';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  bookTourSlot,
  getTourExperience,
  TOUR_TYPE_LABELS,
  tourBookingLabel,
  type TourBookingDetail,
  type TourBookingSummary,
  type TourExperienceDetail,
} from './api';
import workspace from '../workspace/workspace.module.css';
import { Icon } from '../../components/icons';
import controls from '../../components/ui.module.css';
import chips from '../retail/retail.module.css';
import styles from './tourism.module.css';

const PAYMENT_LABELS = {
  sepay: 'Chuyển khoản QR (SePay, tự xác nhận)',
  vietqr: 'VietQR chuyển khoản nhanh',
  vnpay: 'VNPay',
  momo: 'MoMo',
} as const;
type PaymentKey = keyof typeof PAYMENT_LABELS;

const TOUR_STEPS: Record<
  TourExperienceDetail['type'],
  { title: string; detail: string; ink: InkName }[]
> = {
  photo_pass: [
    {
      title: 'Check-in đầu ngõ vườn',
      detail: 'Quét mã QR xác nhận giờ vào luống và nghe hướng dẫn lối đi giữ cành hoa.',
      ink: 'greenhouse',
    },
    {
      title: 'Dạo và chụp ảnh theo mùa',
      detail: 'Tác nghiệp dọc các luống hoa đang độ rộ hoặc dưới giàn đèn vàng.',
      ink: 'lamp-post',
    },
    {
      title: 'Chọn cành hoa tươi (nếu có)',
      detail: 'Trao đổi trực tiếp với chủ vườn khi muốn cắt thêm hoa mang về.',
      ink: 'chrysanthemum-8',
    },
  ],
  self_cut: [
    {
      title: 'Nhận kéo và giỏ tại sân vườn',
      detail: 'Nhà vườn hướng dẫn cách nhận biết độ nở chuẩn để giữ hoa tươi lâu.',
      ink: 'shears',
    },
    {
      title: 'Tự tay cắt hoa ngoài luống',
      detail: 'Chọn cành đạt cỡ, cắt gọn đúng đốt thân theo chỉ dẫn của người trồng.',
      ink: 'chrysanthemum-8',
    },
    {
      title: 'Bó giấy kraft mang về',
      detail: 'Bọc ẩm chân cành bằng giấy kraft tại bàn soạn của vườn.',
      ink: 'kraft-bunch',
    },
  ],
  workshop: [
    {
      title: 'Chọn hoa theo sắc mùa',
      detail: 'Làm quen các giống hoa đang cắt trong ngày và cách xử lý gốc.',
      ink: 'seedling-tray',
    },
    {
      title: 'Thực hành phối và bó giấy kraft',
      detail: 'Người trồng hướng dẫn tỉa lá, căn dáng bó tròn và gói giấy giữ ẩm.',
      ink: 'kraft-bunch',
    },
    {
      title: 'Hoàn thiện bó hoa kèm tem vườn',
      detail: 'Mang thành phẩm về kèm ghi chú chăm hoa tại nhà.',
      ink: 'chrysanthemum-8',
    },
  ],
  group_tour: [
    {
      title: 'Đón đoàn & nghe chuyện nghề',
      detail: 'Chủ vườn giới thiệu lịch mùa vụ và kỹ thuật thắp đèn giữ nụ tại Tây Tựu.',
      ink: 'lamp-post',
    },
    {
      title: 'Tham quan khu nhà lưới & luống hoa',
      detail: 'Quan sát trực tiếp các công đoạn tưới tiêu, tỉa nụ và ghi nhật ký lô.',
      ink: 'greenhouse',
    },
    {
      title: 'Giao lưu & chụp ảnh kỷ niệm',
      detail: 'Mua hoa tại gốc hoặc đặt lịch gửi hàng về theo nhu cầu của đoàn.',
      ink: 'carry-pole',
    },
  ],
};

function calculatePreview(
  unitPriceStr: string,
  guests: number,
  minGuests: number | null,
  discountBps: number,
) {
  const unit = BigInt(unitPriceStr || '0');
  const count = BigInt(Math.max(1, guests));
  const gross = unit * count;
  const eligible = minGuests !== null && guests >= minGuests && discountBps > 0;
  const discount = eligible ? (2n * gross * BigInt(discountBps) + 10_000n) / 20_000n : 0n;
  return { gross, discount, total: gross - discount, eligible };
}

export function TourExperiencePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const user = useSession().data?.user;
  const query = useQuery({
    queryKey: ['tour-experience', id],
    queryFn: ({ signal }) => getTourExperience(id, signal),
    enabled: Boolean(id),
  });
  const [slotParams, setSlotParams] = useSearchParams();
  const selectedSlotId = slotParams.get('khung');
  function setSelectedSlotId(id: string) {
    const next = new URLSearchParams(slotParams);
    next.set('khung', id);
    setSlotParams(next, { replace: true, preventScrollReset: true });
  }
  const [guests, setGuests] = useState(2);
  const [allDates, setAllDates] = useState(false);
  const sepayOn = usePaymentMethods(user?.role === 'member').data?.sepay === true;
  const [pickedMethod, setPaymentMethod] = useState<PaymentKey>();
  // SePay là mặc định khi đã cấu hình.
  const paymentMethod: PaymentKey =
    pickedMethod && (pickedMethod !== 'sepay' || sepayOn)
      ? pickedMethod
      : sepayOn
        ? 'sepay'
        : 'vietqr';

  const slots = query.data?.slots ?? [];
  const activeSlot = selectedSlotId
    ? slots.find((s) => s.id === selectedSlotId && s.spotsLeft > 0)
    : slots.find((s) => s.spotsLeft > 0);

  const showShortList = !allDates && slots.length > 6;
  const shortSlots =
    activeSlot && slots.indexOf(activeSlot) >= 6
      ? [...slots.slice(0, 5), activeSlot]
      : slots.slice(0, 6);
  const book = useWrite(
    async () => {
      if (!activeSlot) throw new Error('Vui lòng chọn khung giờ tham quan.');
      return bookTourSlot(activeSlot.id, { guests, paymentMethod });
    },
    (res) => {
      void navigate(`/ve-tham-quan/${res.booking.code}`);
    },
  );

  if (query.isPending) return <Loading label="Đang mở lịch trải nghiệm tại vườn…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const exp = query.data;
  const unitPrice = activeSlot?.effectivePriceVnd ?? exp.pricePerGuestVnd;
  const preview = calculatePreview(
    unitPrice,
    guests,
    exp.groupDiscountMinGuests,
    exp.groupDiscountBps,
  );

  return (
    <div className={`${styles.page} ${styles.experience}`}>
      <title>{`${exp.title} · vBloom`}</title>
      <header className={styles.heroPanel}>
        <div className={styles.mosaic}>
          <div className={styles.heroBanner}>
            {exp.photos[0] ? (
              <Photo
                media={exp.photos[0]}
                alt={exp.title}
                large
                priority
                sizes="(max-width: 767px) 92vw, 850px"
              />
            ) : (
              <BrandImage
                name="page-experience"
                mobile="page-experience-tall"
                alt={`${exp.title} tại ${exp.farmName}`}
              />
            )}
          </div>
          {exp.photos.length > 1 && (
            <div className={styles.gallery}>
              {exp.photos.slice(1).map((photo, idx) => (
                <a key={photo.id} href={photo.large} target="_blank" rel="noreferrer">
                  <Photo media={photo} alt={`${exp.title} ảnh ${idx + 2}`} large />
                </a>
              ))}
            </div>
          )}
        </div>
        <div className={styles.tourMeta}>
          <p>
            {exp.rating && (
              <a className={styles.score} href="#tour-reviews">
                ★ {exp.rating.toLocaleString('vi-VN')} · {exp.reviewCount} đánh giá
              </a>
            )}
            <Link to={`/nha-vuon/${exp.farmSlug}`}>{exp.farmName}</Link>
          </p>
          <p className={styles.metaMuted}>{exp.farmAddress}</p>
        </div>
        <h1>{exp.title}</h1>
        <div className={styles.nextVisit}>
          <FactList
            min="11.5rem"
            items={[
              { label: 'Loại hình', value: TOUR_TYPE_LABELS[exp.type] },
              { label: 'Thời lượng', value: `${exp.durationMinutes} phút` },
              { label: 'Hủy miễn phí', value: `Trước ${exp.freeCancelHours} giờ` },
            ]}
          />
          {activeSlot && activeSlot.spotsLeft > 0 && (
            <a className={styles.pickSlot} href="#slots-heading">
              Chọn giờ
            </a>
          )}
        </div>
        <p>{exp.description}</p>
      </header>

      <div className={styles.layout}>
        <section className={styles.panel} aria-labelledby="slots-heading">
          <h2 id="slots-heading">Chọn khung giờ tham quan</h2>
          {selectedSlotId && !activeSlot && (
            <p role="alert">
              Khung giờ đã chọn không còn chỗ hoặc không còn mở đặt. Vui lòng chọn giờ khác.
            </p>
          )}
          {!slots.length ? (
            <Empty title="Chưa có khung giờ mở đặt">
              Nhà vườn sẽ cập nhật thêm lịch đón khách mới.
            </Empty>
          ) : (
            <>
              <ul className={styles.slotList}>
                {(showShortList ? shortSlots : slots).map((slot) => (
                  <li key={slot.id}>
                    <label className={styles.slotOption}>
                      <span className={styles.slotMeta}>
                        <input
                          type="radio"
                          name="slotId"
                          value={slot.id}
                          checked={activeSlot?.id === slot.id}
                          disabled={slot.spotsLeft <= 0}
                          onChange={() => setSelectedSlotId(slot.id)}
                        />
                        <span>
                          <strong className={styles.slotTime}>{date(slot.visitDate)}</strong>
                          <span className={styles.slotTime}>
                            {slot.startTime}–{slot.endTime}
                          </span>
                          <small className={styles.metaMuted}>
                            Còn {slot.spotsLeft}/{slot.maxGuests} chỗ
                          </small>
                        </span>
                      </span>
                      <span>{vnd(slot.effectivePriceVnd ?? exp.pricePerGuestVnd)}/khách</span>
                    </label>
                  </li>
                ))}
              </ul>
              {slots.length > 6 && (
                <button
                  type="button"
                  className={styles.moreDates}
                  aria-expanded={!showShortList}
                  onClick={() => setAllDates(showShortList)}
                >
                  {showShortList ? `Xem thêm ${slots.length - 6} khung giờ` : 'Thu gọn lịch'}
                </button>
              )}
            </>
          )}
        </section>

        <div className={styles.stickyBooking}>
          <section
            className={`${styles.panel} ${styles.bookingPanel}`}
            aria-labelledby="booking-heading"
          >
            <h2 id="booking-heading">Đặt vé tham quan</h2>
            {activeSlot && (
              <strong key={activeSlot.id} className={styles.chosenDate}>
                {date(activeSlot.visitDate)} · {activeSlot.startTime}–{activeSlot.endTime}
              </strong>
            )}
            <FactList
              layout="rows"
              items={[
                { label: 'Giá cơ bản', value: `${vnd(exp.pricePerGuestVnd)} / khách` },
                {
                  label: 'Giảm giá nhóm',
                  value: exp.groupDiscountMinGuests
                    ? `${(exp.groupDiscountBps / 100).toFixed(0)}% từ ${exp.groupDiscountMinGuests} khách`
                    : null,
                },
              ]}
            />
            {!activeSlot ? (
              <p className={styles.metaMuted}>
                {slots.length ? (
                  <a href="#slots-heading">Chọn khung giờ còn chỗ để đặt vé.</a>
                ) : (
                  'Nhà vườn chưa mở lịch mới.'
                )}
              </p>
            ) : !user ? (
              <div className={styles.page}>
                <Notice tone="info">
                  Đăng nhập tài khoản khách mua để giữ chỗ và nhận mã QR qua cổng vườn.
                </Notice>
                <ActionLink
                  to={`/dang-nhap?tiep-tuc=${encodeURIComponent(`/trai-nghiem/${exp.slug}${activeSlot ? '?khung=' + activeSlot.id : ''}`)}`}
                >
                  Đăng nhập để đặt lịch
                </ActionLink>
              </div>
            ) : user.role !== 'member' ? (
              <p className={styles.metaMuted}>Tài khoản nội bộ không đặt vé tham quan.</p>
            ) : user.farm?.slug === exp.farmSlug ? (
              <p className={styles.metaMuted}>
                Trải nghiệm của nhà vườn bạn. <Link to="/quan-ly/tham-quan">Quản lý tham quan</Link>
              </p>
            ) : (
              <form
                className={styles.page}
                onSubmit={(event) => {
                  event.preventDefault();
                  book.submit(event, undefined);
                }}
              >
                <Control
                  name="guests"
                  label="Số lượng khách"
                  type="number"
                  min={1}
                  max={Math.max(1, activeSlot.spotsLeft)}
                  value={String(guests)}
                  required
                  onChange={(e) => setGuests(Math.max(1, Math.trunc(Number(e.target.value)) || 1))}
                />
                <Control
                  as="select"
                  name="paymentMethod"
                  label="Phương thức thanh toán"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentKey)}
                >
                  {Object.entries(PAYMENT_LABELS)
                    .filter(([k]) => k !== 'sepay' || sepayOn)
                    .map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                </Control>
                <div className={styles.summary}>
                  <span>Tạm tính: {vnd(preview.gross.toString())}</span>
                  {preview.discount > 0n && (
                    <span>Ưu đãi nhóm: −{vnd(preview.discount.toString())}</span>
                  )}
                  <strong>Tổng thanh toán: {vnd(preview.total.toString())}</strong>
                </div>
                {!user.emailVerifiedAt && (
                  <p className={styles.metaMuted}>
                    Vui lòng <Link to="/xac-minh-email">xác minh email</Link> trước khi đặt vé.
                  </p>
                )}
                <Feedback error={book.error} />
                <Button
                  type="submit"
                  busy={book.isPending}
                  disabled={!user.emailVerifiedAt || activeSlot.spotsLeft < guests}
                >
                  Đặt giữ chỗ &amp; thanh toán
                </Button>
              </form>
            )}
          </section>
          <section
            className={`${styles.panel} ${styles.hostPanel}`}
            aria-label="Thông tin vườn tổ chức"
          >
            <h2>Vườn tổ chức: {exp.farmName}</h2>
            <p className={styles.metaMuted}>{exp.farmAddress}</p>
            <div className={styles.ticketLinks}>
              <ActionLink to={`/nha-vuon/${exp.farmSlug}`} tone="secondary">
                Xem hồ sơ nhà vườn
              </ActionLink>
              <ActionLink to={`/ban-do?vuon=${exp.farmSlug}`} tone="quiet">
                Xem vị trí trên bản đồ
              </ActionLink>
            </div>
          </section>
        </div>
        <div className={styles.mainCol}>
          <PaperTexture variant="giay-do" as="section" className={styles.stepsPanel}>
            <h2>Bạn sẽ làm gì</h2>
            <ol className={styles.stepGuide}>
              {TOUR_STEPS[exp.type].map((step) => (
                <li key={step.title} className={styles.stepGuideItem}>
                  <InkIllustration name={step.ink} size={52} className={styles.stepInk} />
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </PaperTexture>

          {exp.reviews?.length > 0 && (
            <section id="tour-reviews" className={styles.panel}>
              <h2>Khách đã tham quan</h2>
              <strong>
                ★ {exp.rating?.toLocaleString('vi-VN')} / 5 · {exp.reviewCount} đánh giá
              </strong>
              {exp.reviews.map((review) => (
                <article className={styles.review} key={review.id}>
                  <header>
                    <strong>{review.buyerName}</strong>
                    <span aria-label={review.rating + ' trên 5 sao'}>
                      {'★'.repeat(review.rating)}
                    </span>
                  </header>
                  <small>Đã tham quan ngày {date(review.visitDate)}</small>
                  {review.comment && <p>{review.comment}</p>}
                  {review.vendorReply && (
                    <blockquote>
                      <strong>{exp.farmName}</strong>
                      <p>{review.vendorReply}</p>
                    </blockquote>
                  )}
                </article>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export function TourBookingsPage() {
  return (
    <Protected roles={['member']}>
      <Workspace title="Vé tham quan vườn">
        <BookingsList />
      </Workspace>
    </Protected>
  );
}

const BOOKING_GROUPS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'upcoming', label: 'Sắp tới' },
  { key: 'pending', label: 'Chờ thanh toán' },
  { key: 'past', label: 'Đã qua' },
  { key: 'cancelled', label: 'Đã hủy' },
] as const;

function bookingGroup(item: TourBookingSummary, today: string) {
  if (item.status === 'pending_payment') return 'pending';
  if (item.status === 'cancelled') return 'cancelled';
  return item.status === 'confirmed' && item.visitDate >= today ? 'upcoming' : 'past';
}

function BookingsList() {
  const [group, setGroup] = useState<(typeof BOOKING_GROUPS)[number]['key']>('all');
  const today = dayTimeInVietnam(new Date().toISOString()).slice(0, 10);
  const query = useWorkspaceQuery<{ items: TourBookingSummary[] }>('/api/tour-bookings');
  return (
    <QueryContent
      query={query}
      empty={(data) => !data.items.length}
      emptyTitle="Bạn chưa đặt lịch tham quan nào"
      next={<ActionLink to="/ban-do">Khám phá bản đồ nhà vườn</ActionLink>}
    >
      {({ items }) => (
        <section className={workspace.panel}>
          <div className={chips.filterChips} role="group" aria-label="Lọc vé theo trạng thái">
            {BOOKING_GROUPS.map((entry) => {
              const count =
                entry.key === 'all'
                  ? items.length
                  : items.filter((item) => bookingGroup(item, today) === entry.key).length;
              return (
                <button
                  key={entry.key}
                  type="button"
                  className={chips.filterChip}
                  aria-pressed={group === entry.key}
                  onClick={() => setGroup(entry.key)}
                >
                  {entry.label}
                  {count > 0 && <span className={chips.filterCount}>{count}</span>}
                </button>
              );
            })}
          </div>
          <DataTable
            key={group}
            pageSize={15}
            label="Danh sách vé tham quan"
            rows={items.filter((item) => group === 'all' || bookingGroup(item, today) === group)}
            emptyTitle="Không có vé ở nhóm này"
            rowKey={(item) => item.id}
            rowHref={(item) => `/ve-tham-quan/${item.code}`}
            actionsBelow
            rowActions={(item) => (
              <span className={styles.rowOpen}>
                <ActionLink to={`/ve-tham-quan/${item.code}`} tone="secondary">
                  {item.status === 'pending_payment'
                    ? 'Thanh toán'
                    : bookingGroup(item, today) === 'upcoming' && !item.reportedAt
                      ? 'Mở vé & QR'
                      : 'Xem vé'}
                </ActionLink>
              </span>
            )}
            columns={[
              {
                key: 'title',
                header: 'Trải nghiệm',
                title: true,
                cell: (item) => (
                  <span className={styles.tourTitle}>
                    {item.photo && (
                      <img src={item.photo.thumb || item.photo.medium} alt="" loading="lazy" />
                    )}
                    <span>
                      {item.experienceTitle}
                      <small>
                        {item.code}, {item.farmName}
                      </small>
                    </span>
                  </span>
                ),
              },
              {
                key: 'when',
                header: 'Ngày & giờ',
                nowrap: true,
                cell: (item) => `${date(item.visitDate)} ${item.startTime}–${item.endTime}`,
              },
              { key: 'guests', header: 'Số khách', numeric: true, cell: (item) => item.guests },
              {
                key: 'total',
                header: 'Tổng tiền',
                numeric: true,
                cell: (item) => vnd(item.totalVnd),
              },
              {
                key: 'status',
                header: 'Trạng thái',
                cell: (item) => <StatusPill status={item.status} label={tourBookingLabel(item)} />,
              },
            ]}
          />
        </section>
      )}
    </QueryContent>
  );
}

export function TourBookingDetailPage() {
  const { code = '' } = useParams();
  return (
    <Protected roles={['member']}>
      <Workspace title={`Vé tham quan ${code.toUpperCase()}`}>
        <BookingDetail code={code.toUpperCase()} />
      </Workspace>
    </Protected>
  );
}

function calendarFile(booking: TourBookingDetail) {
  const escape = (text: string) =>
    text
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/[,;]/g, (match) => '\\' + match);
  const timestamp = (value: Date) => value.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const slot = (time: string) =>
    timestamp(new Date(`${booking.visitDate}T${time.slice(0, 5)}:00+07:00`));
  return (
    'data:text/calendar;charset=utf-8,' +
    encodeURIComponent(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//vBloom//Tham quan vuon//VI',
        'BEGIN:VEVENT',
        `UID:${booking.id}@vbloom.example`,
        `DTSTAMP:${timestamp(new Date())}`,
        `DTSTART:${slot(booking.startTime)}`,
        `DTEND:${slot(booking.endTime)}`,
        `SUMMARY:${escape(booking.experienceTitle)}`,
        `LOCATION:${escape(booking.farmAddress)}`,
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    )
  );
}

/** Khách báo vườn không đón và theo dõi quyết định của Ban quản lý. */
function TourReportStatus({ booking }: { booking: TourBookingDetail }) {
  if (booking.reportedAt) {
    const outcome = {
      refund: 'Ban quản lý đã quyết định hoàn đủ tiền vé cho bạn.',
      release: 'Ban quản lý đã quyết định trả tiền vé cho nhà vườn.',
    };
    return (
      <Notice
        tone={booking.reportResolution ? 'info' : 'warning'}
        title={`Bạn đã báo vườn không đón lúc ${dateTime(booking.reportedAt)}`}
      >
        <p>{booking.reportReason}</p>
        <p>
          {booking.reportResolution
            ? outcome[booking.reportResolution]
            : 'Tiền vé đang được giữ lại, chờ Ban quản lý xử lý.'}
        </p>
        {booking.reportNote && <p>Ghi chú của Ban quản lý: {booking.reportNote}</p>}
      </Notice>
    );
  }
  if (!booking.canReport) return null;
  return (
    <footer className={styles.ticketFoot}>
      <p className={styles.metaMuted}>
        Đến nơi mà vườn không đón? Hãy báo trước {dateTime(booking.reportDeadline)}.
      </p>
      <Command
        endpoint={`/api/tour-bookings/${booking.code}/report`}
        label="Vườn không đón tôi"
        body={{ version: booking.version }}
        reason="required"
        reasonField={{ key: 'reason', label: 'Chuyện gì đã xảy ra', min: 5, max: 400 }}
        confirm="Tiền vé được giữ lại cho đến khi Ban quản lý quyết định. Mã vào vườn sẽ không dùng được nữa và bạn chỉ báo được một lần."
        dialogFields
      />
    </footer>
  );
}

function BookingDetail({ code }: { code: string }) {
  const client = useQueryClient();
  const query = useWorkspaceQuery<TourBookingDetail>(
    `/api/tour-bookings/${encodeURIComponent(code)}`,
  );
  const simulate = useWrite(
    (paymentId: string) => simulatePayment(paymentId),
    () => {
      void client.invalidateQueries({ queryKey: ['workspace'] });
    },
  );
  return (
    <QueryContent query={query}>
      {(booking) => (
        <div className={styles.page}>
          <section className={`${styles.panel} ${styles.ticketSheet}`}>
            {booking.status === 'pending_payment' && (
              <p className={styles.holdUntil}>
                Hạn giữ chỗ <strong>{dateTime(booking.paymentExpiresAt)}</strong>
              </p>
            )}
            <Ticket
              code={booking.code}
              title={booking.experienceTitle}
              farmName={booking.farmName}
              dateLabel={date(booking.visitDate)}
              timeLabel={`${booking.startTime}–${booking.endTime}`}
              guestsLabel={`${booking.guests} khách`}
              total={vnd(booking.totalVnd)}
              totalHint={
                BigInt(booking.discountVnd) > 0n
                  ? `đã giảm ${vnd(booking.discountVnd)} cho nhóm`
                  : undefined
              }
              status={<StatusPill status={booking.status} label={tourBookingLabel(booking)} />}
              media={
                booking.photo ? (
                  <img
                    src={booking.photo.medium || booking.photo.thumb}
                    alt={booking.farmName}
                    loading="lazy"
                  />
                ) : undefined
              }
              qr={
                booking.qrImage ? (
                  <div className={styles.ticketPass} aria-label="Thẻ QR vào cổng vườn">
                    <img
                      src={booking.qrImage}
                      alt={`Mã QR vé ${booking.code}`}
                      width={180}
                      height={180}
                    />
                    <p className={styles.metaMuted}>
                      Xuất trình mã trong giờ tham quan.{' '}
                      <strong style={{ overflowWrap: 'anywhere' }}>{booking.gateCode}</strong>
                    </p>
                  </div>
                ) : undefined
              }
              actions={
                <div className={styles.ticketLinks}>
                  {booking.status === 'pending_payment' && booking.payment && (
                    <ActionLink to="#thanh-toan-ve">Thanh toán giữ chỗ</ActionLink>
                  )}
                  <ActionLink tone="secondary" to={`/nha-vuon/${booking.farmSlug}`}>
                    <Icon name="sprout" />
                    Xem hồ sơ vườn
                  </ActionLink>
                  <a
                    className={`${controls.button} ${controls.secondary}`}
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(booking.farmAddress)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Icon name="mapPin" />
                    Tìm đường đến nhà vườn
                  </a>
                  {booking.status === 'confirmed' && (
                    <a
                      className={`${controls.button} ${controls.secondary}`}
                      download={`${booking.code}.ics`}
                      href={calendarFile(booking)}
                    >
                      <Icon name="clock" />
                      Thêm vào lịch
                    </a>
                  )}
                </div>
              }
            />
            {booking.cancelReason && (
              <p className={styles.metaMuted}>Lý do hủy {booking.cancelReason}</p>
            )}
            <TourReportStatus booking={booking} />
            {booking.canCancel && (
              <footer className={styles.ticketFoot}>
                <Command
                  endpoint={`/api/tour-bookings/${booking.code}/cancel`}
                  label="Hủy vé tham quan"
                  body={{ version: booking.version }}
                  reason="optional"
                  danger
                  confirm={`Vé đã thanh toán được hủy miễn phí trước giờ tham quan ít nhất ${booking.freeCancelHours} giờ. Hủy vé sẽ trả lại chỗ trống và ghi nhận khoản hoàn nếu đã thanh toán.`}
                />
              </footer>
            )}
          </section>
          {booking.payment && booking.status === 'pending_payment' && (
            <section className={styles.panel} id="thanh-toan-ve">
              <h3>{booking.payment.transfer ? 'Chuyển khoản giữ chỗ' : 'Thông tin thanh toán'}</h3>
              {booking.payment.transfer ? (
                <SepayTransferPanel
                  paymentId={booking.payment.id}
                  transfer={booking.payment.transfer}
                  expiresAt={booking.payment.expiresAt}
                  rebookTo="/trai-nghiem"
                  rebookLabel="Đặt lại vé mới"
                  sandboxAction={
                    booking.payment.sandbox ? (
                      <SandboxSimulateButton
                        busy={simulate.isPending}
                        onClick={() => simulate.mutate(booking.payment!.id)}
                      />
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <p>
                    Mã giao dịch: <strong>{booking.payment.paymentRef}</strong> ·{' '}
                    {vnd(booking.payment.amountVnd)} · Hạn {dateTime(booking.payment.expiresAt)}
                  </p>
                  {booking.payment.qrImage && (
                    <img
                      src={booking.payment.qrImage}
                      alt="Mã VietQR thanh toán vé tham quan"
                      width={180}
                      height={180}
                    />
                  )}
                  {booking.payment.checkoutUrl && (
                    <a href={booking.payment.checkoutUrl}>Mở cổng thanh toán</a>
                  )}
                  {booking.payment.sandbox && (
                    <div style={{ marginBlockStart: '0.75rem' }}>
                      <SandboxSimulateButton
                        busy={simulate.isPending}
                        onClick={() => simulate.mutate(booking.payment!.id)}
                      />
                    </div>
                  )}
                </>
              )}
              <Feedback error={simulate.error} />
            </section>
          )}
          {booking.status === 'completed' && !booking.reviewId && (
            <section className={styles.panel}>
              <ReviewForm tourBookingId={booking.id} artisanName={booking.farmName} />
            </section>
          )}
        </div>
      )}
    </QueryContent>
  );
}
