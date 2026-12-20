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
import { date, dateTime } from '../../lib/format';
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
import { QueryContent, Workspace } from '../workspace/layout';
import {
  bookTourSlot,
  getTourExperience,
  TOUR_BOOKING_STATUS_LABELS,
  TOUR_TYPE_LABELS,
  type TourBookingDetail,
  type TourBookingSummary,
  type TourExperienceDetail,
} from './api';
import styles from './tourism.module.css';
import { PageStatusHeader } from '../workspace/page-status';
import { ActionMenu } from '../workspace/action-menu';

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
            min="8.5rem"
            items={[
              ...(activeSlot && activeSlot.spotsLeft > 0
                ? [
                    {
                      label: 'Ngày giờ',
                      value: `${date(activeSlot.visitDate)} · ${activeSlot.startTime}–${activeSlot.endTime}`,
                    },
                    {
                      label: 'Giá mỗi khách',
                      value: vnd(activeSlot.effectivePriceVnd ?? exp.pricePerGuestVnd),
                    },
                    { label: 'Còn chỗ', value: `${activeSlot.spotsLeft} chỗ` },
                  ]
                : []),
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
                          <strong>
                            {date(slot.visitDate)} · {slot.startTime}–{slot.endTime}
                          </strong>
                          <br />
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

        <section
          className={`${styles.panel} ${styles.stickyBooking}`}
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
              Trải nghiệm của nhà vườn bạn · <Link to="/quan-ly/tham-quan">Quản lý tham quan</Link>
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
          <section className={styles.panel} aria-label="Thông tin vườn tổ chức">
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

function BookingsList() {
  const query = useWorkspaceQuery<{ items: TourBookingSummary[] }>('/api/tour-bookings');
  return (
    <QueryContent
      query={query}
      empty={(data) => !data.items.length}
      emptyTitle="Bạn chưa đặt lịch tham quan nào"
      next={<ActionLink to="/ban-do">Khám phá bản đồ nhà vườn</ActionLink>}
    >
      {({ items }) => (
        <ul className={styles.cards}>
          {items.map((item) => (
            <li key={item.id}>
              <Ticket
                code={item.code}
                title={item.experienceTitle}
                farmName={item.farmName}
                dateLabel={date(item.visitDate)}
                timeLabel={`${item.startTime}–${item.endTime}`}
                guestsLabel={`${item.guests} khách`}
                total={vnd(item.totalVnd)}
                status={
                  <StatusPill
                    status={item.status}
                    label={TOUR_BOOKING_STATUS_LABELS[item.status] ?? item.status}
                  />
                }
                media={
                  item.photo ? (
                    <img
                      src={item.photo.medium || item.photo.thumb}
                      alt={item.farmName}
                      loading="lazy"
                    />
                  ) : undefined
                }
                actions={
                  <ActionLink to={`/ve-tham-quan/${item.code}`} tone="secondary">
                    Mở vé &amp; QR
                  </ActionLink>
                }
              />
            </li>
          ))}
        </ul>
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
          {!booking.qrImage && (
            <PageStatusHeader
              status={
                <StatusPill
                  status={booking.status}
                  label={TOUR_BOOKING_STATUS_LABELS[booking.status] ?? booking.status}
                />
              }
              deadline={
                booking.status === 'pending_payment'
                  ? { label: 'Hạn giữ chỗ', at: booking.paymentExpiresAt }
                  : undefined
              }
              facts={[
                { label: 'Mã vé', value: booking.code },
                { label: 'Ngày tham quan', value: date(booking.visitDate) },
                { label: 'Khung giờ', value: `${booking.startTime}–${booking.endTime}` },
                { label: 'Khách', value: booking.guests },
              ]}
              action={
                booking.status === 'pending_payment' && booking.payment ? (
                  <ActionLink to="#thanh-toan-ve">Thanh toán giữ chỗ</ActionLink>
                ) : undefined
              }
              menu={
                booking.canCancel && (
                  <ActionMenu>
                    <Command
                      endpoint={`/api/tour-bookings/${booking.code}/cancel`}
                      label="Hủy vé tham quan"
                      body={{ version: booking.version }}
                      reason="optional"
                      danger
                      confirm={`Vé đã thanh toán được hủy miễn phí trước giờ tham quan ít nhất ${booking.freeCancelHours} giờ. Hủy vé sẽ trả lại chỗ trống và ghi nhận khoản hoàn nếu đã thanh toán.`}
                    />
                  </ActionMenu>
                )
              }
            />
          )}{' '}
          <section className={styles.panel}>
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
              status={
                <StatusPill
                  status={booking.status}
                  label={TOUR_BOOKING_STATUS_LABELS[booking.status] ?? booking.status}
                />
              }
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
                  <Link to={`/nha-vuon/${booking.farmSlug}`}>Xem hồ sơ vườn</Link>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(booking.farmAddress)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Tìm đường đến nhà vườn
                  </a>
                  {booking.status === 'confirmed' && (
                    <a download={`${booking.code}.ics`} href={calendarFile(booking)}>
                      Thêm vào lịch
                    </a>
                  )}
                </div>
              }
            />
            {booking.cancelReason && (
              <p className={styles.metaMuted}>Lý do hủy {booking.cancelReason}</p>
            )}
          </section>
          {booking.qrImage && booking.canCancel && (
            <Command
              endpoint={`/api/tour-bookings/${booking.code}/cancel`}
              label="Hủy vé tham quan"
              body={{ version: booking.version }}
              reason="optional"
              danger
              confirm={`Vé đã thanh toán được hủy miễn phí trước giờ tham quan ít nhất ${booking.freeCancelHours} giờ. Hủy vé sẽ trả lại chỗ trống và ghi nhận khoản hoàn nếu đã thanh toán.`}
            />
          )}{' '}
          {booking.payment && booking.status === 'pending_payment' && (
            <section className={styles.panel} id="thanh-toan-ve">
              <h3>{booking.payment.transfer ? 'Chuyển khoản giữ chỗ' : 'Thông tin thanh toán'}</h3>
              {booking.payment.transfer ? (
                <SepayTransferPanel
                  paymentId={booking.payment.id}
                  transfer={booking.payment.transfer}
                  expiresAt={booking.payment.expiresAt}
                  rebookTo="/tham-quan"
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
