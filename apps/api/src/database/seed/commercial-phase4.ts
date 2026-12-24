import { seedAuthUser } from './seed-user.js';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Clock, FixedClock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { Account } from '../../modules/auth/account.entity.js';
import type { AuthUser } from '../../modules/auth/auth.types.js';
import { PriceBoardService } from '../../modules/community/price-board.service.js';
import { MessagingService } from '../../modules/messaging/messaging.service.js';
import { PaymentsService } from '../../modules/payments/payments.service.js';
import { ReviewsService } from '../../modules/reviews/reviews.service.js';
import { TOUR_EXPERIENCE_PHOTO, TourismService } from '../../modules/tourism/tourism.service.js';
import {
  TourismSettlementService,
  type TourBookingRow,
} from '../../modules/tourism/tourism-settlement.service.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { DemoImages } from './generated-assets.js';
import { withSeedClock } from './seed-clock.js';

function currentIsoWeek(date: Date): string {
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const d = new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export const TOUR_EXPERIENCE_PHOTOS: Readonly<Record<string, readonly string[]>> = {
  'Ngắm bình minh ruộng cúc thắp đèn Tây Tựu': [
    'tour-lamp-night-cover',
    'tour-lamp-night-activity',
    'storefront-cuc-dawn',
  ],
  'Tự tay cắt hoa hồng tại nhà kính Tây Tựu': [
    'tour-dawn-cut-cover',
    'tour-dawn-cut-activity',
    'storefront-hong-greenhouse',
  ],
  'Workshop cắm hoa ly cùng nghệ nhân làng nghề': [
    'tour-arrange-cover',
    'tour-arrange-activity',
    'storefront-ly-mist',
  ],
  'Tham quan quy trình trồng hoa hồng theo đoàn': [
    'tour-group-cover',
    'tour-group-activity',
    'storefront-mixed-terrace',
  ],
};

const farmSlugs = [
  'vuon-cuc-ong-lam',
  'hong-tay-tuu-ba-hanh',
  'vuon-ly-co-thu',
  'hong-som-co-lien',
];
const experienceSpecs: {
  farmIndex: number;
  title: string;
  type: 'photo_pass' | 'self_cut' | 'workshop' | 'group_tour';
  description: string;
  durationMinutes: number;
  pricePerGuestVnd: string;
  groupDiscountMinGuests?: number;
  groupDiscountBps?: number;
  freeCancelHours: number;
}[] = [
  {
    farmIndex: 0,
    title: 'Ngắm bình minh ruộng cúc thắp đèn Tây Tựu',
    type: 'photo_pass',
    description:
      'Vé chụp ảnh tại luống cúc đại đóa vào khung giờ sáng sớm, kèm nước trà hoa cúc ấm và hướng dẫn góc chụp giữa ruộng hoa.',
    durationMinutes: 90,
    pricePerGuestVnd: '80000',
    groupDiscountMinGuests: 4,
    groupDiscountBps: 1000,
    freeCancelHours: 24,
  },
  {
    farmIndex: 1,
    title: 'Tự tay cắt hoa hồng tại nhà kính Tây Tựu',
    type: 'self_cut',
    description:
      'Trải nghiệm cắt và bó 10 cành hồng nhung cổ ngay tại nhà kính cùng chủ vườn, bao gồm kéo cắt chuyên dụng và giấy gói mộc.',
    durationMinutes: 120,
    pricePerGuestVnd: '180000',
    groupDiscountMinGuests: 4,
    groupDiscountBps: 1000,
    freeCancelHours: 24,
  },
  {
    farmIndex: 2,
    title: 'Workshop cắm hoa ly cùng nghệ nhân làng nghề',
    type: 'workshop',
    description:
      'Thực hành xử lý gốc ly ù thơm lâu và phối bình để bàn đón khách, mang thành phẩm về nhà.',
    durationMinutes: 150,
    pricePerGuestVnd: '260000',
    groupDiscountMinGuests: 5,
    groupDiscountBps: 1500,
    freeCancelHours: 24,
  },
  {
    farmIndex: 3,
    title: 'Tham quan quy trình trồng hoa hồng theo đoàn',
    type: 'group_tour',
    description:
      'Chuyến đi thực tế tìm hiểu giống hồng cắt cành, hệ thống tưới nhỏ giọt và khu đóng gói lạnh cho khách sỉ và trường học.',
    durationMinutes: 120,
    pricePerGuestVnd: '120000',
    groupDiscountMinGuests: 6,
    groupDiscountBps: 1500,
    freeCancelHours: 24,
  },
];

export async function seedCommercialPhase4(app: INestApplication) {
  const db = app.get(DataSource);
  const meta = db.getRepository(ApplicationMetadata);
  const key = 'demo-commercial-phase4-v1';
  if (await meta.existsBy({ key })) return;

  const now = app.get(Clock).now();
  const today = vnDate(now);
  const asUser = (account: Account) => seedAuthUser(db.manager, account);

  const buyer = await asUser(
    await db.manager.findOneByOrFail(Account, { email: 'khachmua1@demo.vbloom.example' }),
  );
  const farmUsers = await Promise.all(
    farmSlugs.map(async (slug) => {
      const profile = await db.manager.findOneByOrFail(ArtisanProfile, { slug });
      const account = await db.manager.findOneByOrFail(Account, { id: profile.accountId });
      return { profile, user: await asUser(account) };
    }),
  );

  const tourism = app.get(TourismService);

  const payments = app.get(PaymentsService);

  const images = new DemoImages(app);

  const createdSlots: string[] = [];
  for (const spec of experienceSpecs) {
    const farm = farmUsers[spec.farmIndex]!;
    const exp = await tourism.createExperience(farm.user, {
      title: spec.title,
      type: spec.type,
      description: spec.description,
      durationMinutes: spec.durationMinutes,
      pricePerGuestVnd: spec.pricePerGuestVnd,
      groupDiscountMinGuests: spec.groupDiscountMinGuests,
      groupDiscountBps: spec.groupDiscountBps,
      freeCancelHours: spec.freeCancelHours,
    });
    const photos = (TOUR_EXPERIENCE_PHOTOS[spec.title] ?? [])
      .map((photoKey) => images.optional(photoKey))
      .filter((asset): asset is NonNullable<typeof asset> => Boolean(asset));
    if (photos.length > 0) {
      await images.replace(TOUR_EXPERIENCE_PHOTO, exp.id, photos, 'public');
    }
    const slot1 = await tourism.createSlot(farm.user, exp.id, {
      visitDate: addDays(today, 2),
      ...hours[spec.type],
      maxGuests: 16,
    });
    createdSlots.push(slot1.id);
  }

  // 1) Vé confirmed sắp tới cho khách mua minh họa
  const upcoming = await tourism.book(
    buyer,
    createdSlots[0]!,
    { guests: 2, paymentMethod: 'vietqr' },
    '127.0.0.1',
  );
  await payments.simulate(buyer, upcoming.payment.id);

  await meta.save({ key, value: '1' });
}

const hours = {
  photo_pass: { startTime: '05:30', endTime: '07:00' },
  self_cut: { startTime: '08:00', endTime: '10:00' },
  workshop: { startTime: '14:00', endTime: '16:30' },
  group_tour: { startTime: '09:00', endTime: '11:00' },
};

const impressions = {
  photo_pass: [
    'Đến lúc trời còn xanh, đèn trên luống vẫn sáng. Chị chủ chỉ chỗ đứng để chụp cả hàng cúc mà không giẫm vào cây.',
    'Sương buổi sớm khá dày, nên mang giày dễ lau. Cả nhà thích nhất ấm trà cúc sau buổi chụp.',
    'Khoảng sáu giờ nắng vừa qua mái che. Bác chủ còn giúp hai mẹ con chụp chung một tấm.',
    'Bác chủ chuẩn bị sẵn ghế thấp cho bà ngồi nghỉ. Đoạn gần cổng có nhiều góc chụp đẹp, không cần đi xa.',
  ],
  self_cut: [
    'Lần đầu mình biết chọn nụ hồng vừa hé. Bó mang về đến ngày thứ tư vẫn lên màu đẹp.',
    'Có sẵn kéo và giấy gói. Lối vào nhà kính hơi khó tìm, gọi trước thì cô ra đón ngay.',
    'Hai chị em mỗi người tự bó một kiểu. Cô chỉ cả cách cắt lại gốc và thay nước khi về nhà.',
  ],
  workshop: [
    'Cô hướng dẫn từng người chỉnh độ cao cành ly. Bình nhỏ mang về vừa khít bàn ăn nhà mình.',
    'Lớp ít người nên được sửa dáng bình khá kỹ. Mình muốn có thêm thời gian thử cách phối thứ hai.',
    'Mẹ mình rất thích phần chọn nụ và tỉa lá. Ba ngày sau buổi học bông đầu tiên mới nở.',
    'Mình đến một mình, cô xếp ngồi cùng hai bạn mới học nên rất thoải mái. Có cả dây buộc để chở bình về.',
    'Lúc về còn được ghi lại tên từng loại lá đệm. Mình đã thử cắm lại ở nhà theo cách cô chỉ.',
  ],
  group_tour: [
    'Lớp mình được chia nhóm xem tưới nhỏ giọt và đóng thùng. Các bạn hỏi nhiều nhất ở khu phân loại hoa.',
    'Đoàn đông nên đoạn đầu hơi khó nghe. Khi vào nhà lưới được tách nhóm nhỏ, ai cũng nhìn rõ.',
    'Chủ vườn cho so từng cỡ cành ngay tại bàn đóng gói. Hai tiếng vừa đủ cho nhóm cửa hàng chúng tôi.',
    'Nên dành thêm ít phút cho phần xem kho lạnh. Cả nhóm được thử phân biệt cành đạt chuẩn bằng thước đo.',
  ],
};

/**
 * Một chuyến tham quan đã xong: mở khung giờ hai ngày trước, đặt vé, trả tiền, soát vé rồi quyết toán,
 * đúng thứ tự thời gian bằng đồng hồ seed. Người gọi đặt lại đồng hồ sau khi xong.
 */
export async function completeDemoVisit(
  app: INestApplication,
  clock: FixedClock,
  input: {
    owner: AuthUser;
    buyer: AuthUser;
    experienceId: string;
    type: keyof typeof hours;
    visitDate: string;
    guests: number;
    maxGuests: number;
  },
) {
  const { owner, buyer, visitDate } = input;
  const db = app.get(DataSource);
  const tourism = app.get(TourismService);
  const time = hours[input.type];
  return withSeedClock(db, clock, async () => {
    clock.set(new Date(addDays(visitDate, -2) + 'T10:00:00+07:00'));
    const slot = await tourism.createSlot(owner, input.experienceId, {
      visitDate,
      ...time,
      maxGuests: input.maxGuests,
    });
    const visit = await tourism.book(
      buyer,
      slot.id,
      { guests: input.guests, paymentMethod: 'vnpay' },
      '127.0.0.1',
    );
    await app.get(PaymentsService).simulate(buyer, visit.payment.id);
    clock.set(new Date(visitDate + 'T' + time.startTime + ':00+07:00'));
    const pass = await tourism.detail(buyer, visit.booking.code);
    await tourism.checkIn(owner, visit.booking.code, { proof: pass.gateCode!.split('.')[1]! });
    clock.set(new Date(visitDate + 'T' + time.endTime + ':00+07:00'));
    await db.transaction(async (manager) => {
      const [locked] = await manager.query<TourBookingRow[]>(
        'SELECT * FROM tour_bookings WHERE id=$1 FOR UPDATE',
        [visit.booking.id],
      );
      if (locked?.status !== 'checked_in') throw new Error('Chưa soát vé.');
      await app.get(TourismSettlementService).complete(manager, locked, owner.id);
    });
    return { bookingId: visit.booking.id };
  });
}

/** Chỉ bổ sung cho bốn trải nghiệm gốc. Không mở lại lịch chủ vườn đã đóng. */
export async function refreshDemoVisits(app: INestApplication, clock: FixedClock) {
  const db = app.get(DataSource);
  const meta = db.getRepository(ApplicationMetadata);
  if (
    !(await meta.existsBy({ key: 'demo' })) ||
    !(await meta.existsBy({ key: 'demo-commercial-phase4-v1' }))
  ) {
    throw new Error('Cần bộ dữ liệu demo đã có trải nghiệm.');
  }
  const now = clock.now();
  const today = vnDate(now);
  const asUser = (account: Account) => seedAuthUser(db.manager, account);
  const tourism = app.get(TourismService);
  const payments = app.get(PaymentsService);
  const reviews = app.get(ReviewsService);
  const priceBoard = app.get(PriceBoardService);
  const buyers: AuthUser[] = [];
  const members = (await db.getRepository(Account).findBy({ role: 'member', status: 'active' }))
    .filter((a) => a.email.endsWith('@demo.vbloom.example') && a.emailVerifiedAt)
    .sort((a, b) => a.email.localeCompare(b.email));
  for (const account of members) {
    const user = await asUser(account);
    // Chỉ lấy thành viên chưa có nhà vườn làm khách mua thuần (chủ vườn không mua của chính mình).
    if (!user.farm) buyers.push(user);
  }
  if (buyers.length < 3) throw new Error('Cần ít nhất ba khách mua demo đã xác minh.');
  const inbox = app.get(MessagingService);
  const experiences = await db.query<{ id: string; type: keyof typeof hours; accountId: string }[]>(
    `SELECT e.id,e.type,f."accountId" FROM tour_experiences e
      JOIN artisan_profiles f ON f.id=e."artisanId" JOIN accounts a ON a.id=f."accountId"
      JOIN unnest($1::text[], $2::text[], $3::text[]) AS spec(title, slug, kind)
        ON e.title=spec.title AND f.slug=spec.slug AND e.type::text=spec.kind
      WHERE e.status='active' AND a.status='active' AND f.status='active'
        AND a.email LIKE '%@demo.vbloom.example' ORDER BY e.type`,
    [
      experienceSpecs.map((s) => s.title),
      experienceSpecs.map((s) => farmSlugs[s.farmIndex]),
      experienceSpecs.map((s) => s.type),
    ],
  );
  for (const [index, exp] of experiences.entries()) {
    const owner = await asUser(await db.manager.findOneByOrFail(Account, { id: exp.accountId }));
    const time = hours[exp.type];
    const days = await db.query<{ day: string }[]>(
      'SELECT "visitDate"::text AS day FROM tour_slots WHERE "experienceId"=$1',
      [exp.id],
    );
    const occupied = new Set(days.map((row) => row.day));
    for (let offset = 1; offset <= 42; offset++) {
      const visitDate = addDays(today, offset);
      const weekday = new Date(visitDate).getUTCDay();
      if (occupied.has(visitDate) || ![0, 6, 2 + index].includes(weekday)) continue;
      await tourism.createSlot(owner, exp.id, {
        visitDate,
        ...time,
        maxGuests: [12, 16, 24, 8][index % 4]!,
      });
    }

    // Phân bố khách đã giữ chỗ ở một vài ngày gần nhất, để lại chỗ cho khách thử đặt.
    const upcoming = await db.query<{ id: string; free: number }[]>(
      `SELECT id, "maxGuests"-"bookedGuests" AS free FROM tour_slots
       WHERE "experienceId"=$1 AND "visitDate">$2 AND status='open'
         AND "startTime"=$3 AND "endTime"=$4 AND "priceOverrideVnd" IS NULL
       ORDER BY "visitDate" LIMIT 3`,
      [exp.id, today, time.startTime, time.endTime],
    );
    for (const [i, slot] of upcoming.entries()) {
      const key = 'demo-upcoming:' + exp.id + ':' + i;
      const guests = exp.type === 'group_tour' ? 6 + i : 1 + ((index + i) % 4);
      if (slot.free < guests + 3 || (await meta.existsBy({ key }))) continue;
      const buyer = buyers[(index + i) % buyers.length]!;
      const visit = await tourism.book(
        buyer,
        slot.id,
        { guests, paymentMethod: 'vietqr' },
        '127.0.0.1',
      );
      await payments.simulate(buyer, visit.payment.id);
      await meta.save({ key, value: visit.booking.id });
    }
    // Dùng đồng hồ seed cho cả đặt vé, soát vé và hoàn tất, không sửa giao dịch cũ.
    for (const [i, comment] of impressions[exp.type].entries()) {
      const key = 'demo-visit:' + exp.id + ':' + i;
      if (await meta.existsBy({ key })) continue;
      const buyer = buyers[(index + i) % buyers.length]!;
      let visitDate = addDays(today, -(2 + i * 3 + index));
      while (occupied.has(visitDate)) visitDate = addDays(visitDate, -1);
      occupied.add(visitDate);
      try {
        const visit = await completeDemoVisit(app, clock, {
          owner,
          buyer,
          experienceId: exp.id,
          type: exp.type,
          visitDate,
          guests: exp.type === 'group_tour' ? 10 : 2,
          maxGuests: 18,
        });
        clock.advance(3 * 3600000);
        const review = await reviews.create(buyer, {
          tourBookingId: visit.bookingId,
          overallRating: i === 1 || (exp.type === 'group_tour' && i === 3) ? 4 : 5,
          freshnessRating: 5,
          packagingRating: 5,
          timelinessRating: i === 1 ? 4 : 5,
          comment,
        });
        await db.query('UPDATE reviews SET "createdAt"=$1 WHERE id=$2', [clock.now(), review.id]);
        await meta.save({ key, value: visit.bookingId });
      } finally {
        clock.set(now);
      }
    }
  }
  // Hội thoại chỉ gắn giao dịch giữa các tài khoản hư cấu của bộ seed.
  const disputes = await db.query<
    { id: string; buyerId: string; accountId: string; retail: boolean }[]
  >(
    `SELECT d.id,d."buyerId",f."accountId",d."retailOrderId" IS NOT NULL AS retail
     FROM disputes d LEFT JOIN allocations a ON a.id=d."allocationId"
     LEFT JOIN retail_orders r ON r.id=d."retailOrderId"
     JOIN artisan_profiles f ON f.id=coalesce(a."artisanId",r."artisanId")
     JOIN accounts owner ON owner.id=f."accountId"
     WHERE d.status='under_mediation' AND d."buyerId"=ANY($1::uuid[])
       AND owner.email LIKE '%@demo.vbloom.example' AND owner.status='active' AND f.status='active'
       AND NOT EXISTS (SELECT 1 FROM conversations c WHERE c."contextId"=d.id)
     ORDER BY d.id LIMIT 2`,
    [buyers.map((b) => b.id)],
  );
  for (const dispute of disputes) {
    const buyer = buyers.find((b) => b.id === dispute.buyerId)!;
    const owner = await asUser(
      await db.manager.findOneByOrFail(Account, { id: dispute.accountId }),
    );
    const thread = await inbox.open(buyer, {
      contextType: 'dispute_thread',
      contextId: dispute.id,
    });
    if (!thread) continue;
    await inbox.send(buyer, thread.id, {
      body: dispute.retail
        ? 'Mình đã gửi ảnh bó hoa khi mở hộp. Vườn xem giúp phần cành bị dập nhé.'
        : 'Mình đã tách riêng số cành bị xước và gửi ảnh rồi. Nhờ vườn đối chiếu giúp với phiếu giao.',
    });
    await inbox.send(owner, thread.id, {
      body: dispute.retail
        ? 'Vườn đã nhận ảnh. Bạn giữ giúp vỏ hộp có tem lô để bên mình kiểm tra lại chuyến giao nhé.'
        : 'Mình đang đối chiếu với người đóng thùng. Bạn cho mình xin thêm ảnh tem lô trên kiện nhé.',
    });
    await inbox.send(buyer, thread.id, {
      body: 'Mình vẫn giữ tem và bao bì, chiều nay mình gửi thêm ảnh.',
    });
  }
  const moderatorAccount =
    (await db.manager.findOneBy(Account, { email: 'moderator@demo.vbloom.example' })) ??
    (await db.manager.findOneByOrFail(Account, { role: 'admin' }));
  const moderator = await asUser(moderatorAccount);

  // Giữ nguyên các dòng đã có, chỉ thêm mặt hàng còn thiếu trong bốn tuần.
  const categories = (await db.query(
    'SELECT id, slug FROM flower_categories ORDER BY position ASC',
  )) as { id: string; slug: string }[];
  const catBySlug = new Map(categories.map((c) => [c.slug, c.id]));

  const priceItems: {
    slug: string;
    flowerLabel: string;
    grade: string;
    unit: 'canh' | 'bo' | 'chau';
    minPriceVnd: string;
    maxPriceVnd: string;
    trend: 'up' | 'down' | 'flat';
    note: string;
  }[] = [
    {
      slug: 'hoa-cuc',
      flowerLabel: 'Cúc đại đóa vàng Tây Tựu',
      grade: 'Loại 1 (bông 12+ cm)',
      unit: 'canh',
      minPriceVnd: '3200',
      maxPriceVnd: '4200',
      trend: 'up',
      note: 'Nhu cầu đầu tháng âm lịch tăng nhẹ',
    },
    {
      slug: 'cuc-hoa-mi',
      flowerLabel: 'Cúc họa mi chùm trắng',
      grade: 'Loại 1',
      unit: 'bo',
      minPriceVnd: '35000',
      maxPriceVnd: '48000',
      trend: 'flat',
      note: 'Bó tiêu chuẩn 10–12 cành',
    },
    {
      slug: 'hoa-hong',
      flowerLabel: 'Hồng nhung Tây Tựu cành dài',
      grade: 'Loại A (50–60 cm)',
      unit: 'bo',
      minPriceVnd: '75000',
      maxPriceVnd: '95000',
      trend: 'up',
      note: '1 bó 50 cành giao buổi sáng',
    },
    {
      slug: 'hoa-ly',
      flowerLabel: 'Hoa ly ù đỏ 5 tai',
      grade: 'Loại 1',
      unit: 'canh',
      minPriceVnd: '28000',
      maxPriceVnd: '36000',
      trend: 'down',
      note: 'Nguồn cung ổn định từ nhà lưới',
    },
    {
      slug: 'hoa-dong-tien',
      flowerLabel: 'Đồng tiền kép hồng phấn',
      grade: 'Loại A',
      unit: 'bo',
      minPriceVnd: '42000',
      maxPriceVnd: '52000',
      trend: 'flat',
      note: 'Bó 20 bông đóng thùng giấy',
    },
  ];
  priceItems.push(
    {
      slug: 'cat-tuong',
      flowerLabel: 'Cát tường tím viền trắng',
      grade: 'Bó 10 cành',
      unit: 'bo',
      minPriceVnd: '68000',
      maxPriceVnd: '84000',
      trend: 'flat',
      note: 'Cành dài từ 50 cm',
    },
    {
      slug: 'lay-on',
      flowerLabel: 'Lay ơn đỏ',
      grade: 'Loại 1',
      unit: 'canh',
      minPriceVnd: '5400',
      maxPriceVnd: '6900',
      trend: 'up',
      note: 'Bông đầu vừa lên màu',
    },
    {
      slug: 'thuoc-duoc',
      flowerLabel: 'Thược dược cánh kép',
      grade: 'Bó 10 cành',
      unit: 'bo',
      minPriceVnd: '55000',
      maxPriceVnd: '72000',
      trend: 'down',
      note: 'Bó cùng màu, giao sáng sớm',
    },
  );
  for (let age = 0; age < 4; age++) {
    const week = currentIsoWeek(new Date(now.getTime() - age * 7 * 86400000));
    const existing = await priceBoard.list({ week });
    for (const item of priceItems) {
      const categoryId = catBySlug.get(item.slug);
      if (!categoryId || existing.items.some((row) => row.flowerLabel === item.flowerLabel))
        continue;
      const delta =
        age *
        (item.trend === 'up' ? -1 : item.trend === 'down' ? 1 : 0) *
        (item.unit === 'bo' ? 1000 : 100);
      await priceBoard.create(moderator, {
        categoryId,
        flowerLabel: item.flowerLabel,
        grade: item.grade,
        unit: item.unit,
        minPriceVnd: String(Number(item.minPriceVnd) + delta),
        maxPriceVnd: String(Number(item.maxPriceVnd) + delta),
        trend: item.trend,
        effectiveWeek: week,
        note: item.note,
      });
    }
  }
}
