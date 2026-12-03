import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { Account } from '../../modules/auth/account.entity.js';
import type { AuthUser } from '../../modules/auth/auth.types.js';
import { PriceBoardService } from '../../modules/community/price-board.service.js';
import { PaymentsService } from '../../modules/payments/payments.service.js';
import { ReviewsService } from '../../modules/reviews/reviews.service.js';
import { TOUR_EXPERIENCE_PHOTO, TourismService } from '../../modules/tourism/tourism.service.js';
import {
  TourismSettlementService,
  type TourBookingRow,
} from '../../modules/tourism/tourism-settlement.service.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { DemoImages } from './generated-assets.js';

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

export async function seedCommercialPhase4(app: INestApplication) {
  const db = app.get(DataSource);
  const meta = db.getRepository(ApplicationMetadata);
  const key = 'demo-commercial-phase4-v1';
  if (await meta.existsBy({ key })) return;

  const now = app.get(Clock).now();
  const today = vnDate(now);
  const asUser = (account: Account): AuthUser => ({ ...account, sessionId: '' });

  const buyer = asUser(
    await db.manager.findOneByOrFail(Account, { email: 'khachmua1@demo.vbloom.example' }),
  );
  const moderatorAccount =
    (await db.manager.findOneBy(Account, { email: 'moderator@demo.vbloom.example' })) ??
    (await db.manager.findOneByOrFail(Account, { role: 'admin' }));
  const moderator = asUser(moderatorAccount);

  const farmSlugs = [
    'vuon-cuc-ong-lam',
    'hong-tay-tuu-ba-hanh',
    'vuon-ly-co-thu',
    'hong-som-co-lien',
  ];
  const farmUsers = await Promise.all(
    farmSlugs.map(async (slug) => {
      const profile = await db.manager.findOneByOrFail(ArtisanProfile, { slug });
      const account = await db.manager.findOneByOrFail(Account, { id: profile.accountId });
      return { profile, user: asUser(account) };
    }),
  );

  const tourism = app.get(TourismService);
  const settlement = app.get(TourismSettlementService);
  const payments = app.get(PaymentsService);
  const reviews = app.get(ReviewsService);
  const priceBoard = app.get(PriceBoardService);
  const images = new DemoImages(app);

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

  const createdSlots: { expId: string; slotId: string; owner: AuthUser }[] = [];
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
      startTime: '08:00',
      endTime: '10:00',
      maxGuests: 16,
    });
    await tourism.createSlot(farm.user, exp.id, {
      visitDate: addDays(today, 3),
      startTime: '15:00',
      endTime: '17:00',
      maxGuests: 16,
    });
    createdSlots.push({ expId: exp.id, slotId: slot1.id, owner: farm.user });
  }

  // 1) Vé confirmed sắp tới cho khách mua minh họa
  const upcoming = await tourism.book(
    buyer,
    createdSlots[0]!.slotId,
    { guests: 2, paymentMethod: 'vietqr' },
    '127.0.0.1',
  );
  await payments.simulate(buyer, upcoming.payment.id);

  // 2) Vé đã tham quan hoàn tất + giải ngân + đánh giá "Tham quan vườn"
  const visited = await tourism.book(
    buyer,
    createdSlots[1]!.slotId,
    { guests: 2, paymentMethod: 'vnpay' },
    '127.0.0.1',
  );
  await payments.simulate(buyer, visited.payment.id);
  await tourism.checkIn(createdSlots[1]!.owner, visited.booking.code, {});
  await db.transaction(async (manager) => {
    const [locked] = await manager.query<TourBookingRow[]>(
      'SELECT * FROM tour_bookings WHERE id = $1 FOR UPDATE',
      [visited.booking.id],
    );
    if (locked && locked.status === 'checked_in') {
      await settlement.complete(manager, locked, createdSlots[1]!.owner.id);
    }
  });
  await reviews.create(buyer, {
    tourBookingId: visited.booking.id,
    overallRating: 5,
    freshnessRating: 5,
    packagingRating: 5,
    timelinessRating: 5,
    comment: 'Trải nghiệm tự cắt hoa hồng tại nhà kính Tây Tựu rất thú vị và hoa tươi lâu.',
  });

  // Bảng giá sỉ tham khảo tuần hiện tại
  const categories = (await db.query(
    'SELECT id, slug FROM flower_categories ORDER BY position ASC',
  )) as { id: string; slug: string }[];
  const catBySlug = new Map(categories.map((c) => [c.slug, c.id]));
  const fallbackCategoryId = categories[0]?.id;
  const week = currentIsoWeek(now);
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
      slug: 'hoa-cuc',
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
      slug: 'dong-tien',
      flowerLabel: 'Đồng tiền kép hồng phấn',
      grade: 'Loại A',
      unit: 'bo',
      minPriceVnd: '42000',
      maxPriceVnd: '52000',
      trend: 'flat',
      note: 'Bó 20 bông đóng thùng giấy',
    },
  ];
  for (const item of priceItems) {
    const categoryId = catBySlug.get(item.slug) ?? fallbackCategoryId;
    if (!categoryId) continue;
    await priceBoard.create(moderator, {
      categoryId,
      flowerLabel: item.flowerLabel,
      grade: item.grade,
      unit: item.unit,
      minPriceVnd: item.minPriceVnd,
      maxPriceVnd: item.maxPriceVnd,
      trend: item.trend,
      effectiveWeek: week,
      note: item.note,
    });
  }

  await meta.save({ key, value: '1' });
}
