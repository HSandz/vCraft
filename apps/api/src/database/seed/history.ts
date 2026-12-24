import type { INestApplication } from '@nestjs/common';
import { DataSource, In, Not } from 'typeorm';
import type { FixedClock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { Account } from '../../modules/auth/account.entity.js';
import { AuthService } from '../../modules/auth/auth.service.js';
import type { AuthUser } from '../../modules/auth/auth.types.js';
import { SavedAddress } from '../../modules/auth/profile.entity.js';
import { Product, ProductVariant } from '../../modules/catalog/catalog.entities.js';
import { ShipmentsService } from '../../modules/logistics/shipments.service.js';
import { Notification } from '../../modules/notifications/notification.entity.js';
import { NotificationOutbox } from '../../modules/notifications/outbox.entities.js';
import { FulfillmentService } from '../../modules/orders/fulfillment.service.js';
import { OrdersService } from '../../modules/orders/orders.service.js';
import { PaymentsService } from '../../modules/payments/payments.service.js';
import { Bid, QuotationRequest } from '../../modules/quotations/quotation.entities.js';
import { QuotationsService } from '../../modules/quotations/quotations.service.js';
import { CartService } from '../../modules/retail/cart.service.js';
import { RetailOrder } from '../../modules/retail/retail.entities.js';
import { RetailService } from '../../modules/retail/retail.service.js';
import { TourExperience, TourSlot } from '../../modules/tourism/tourism.entities.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { completeDemoVisit } from './commercial-phase4.js';
import { DemoImages } from './generated-assets.js';
import { withSeedClock } from './seed-clock.js';
import { seedAuthUser } from './seed-user.js';

const KEY = 'demo-history-v1';

/** Số ngày trước hôm nay của từng giao dịch; không có ngày 0 để không dồn thêm vào hôm seed. */
const WHOLESALE: readonly [daysAgo: number, stems: number][] = [
  [71, 400],
  [63, 300],
  [55, 900],
  [47, 800],
  [38, 1000],
  [32, 600],
  [26, 450],
  [18, 650],
  [11, 300],
  [4, 550],
];
const RETAIL_DAYS = [
  73, 69, 66, 60, 57, 54, 50, 46, 43, 40, 36, 34, 31, 29, 27, 24, 23, 21, 19, 16, 14, 13, 11, 9, 8,
  6, 5, 3, 2, 1,
];
const TOUR_DAYS = [74, 67, 62, 58, 53, 49, 45, 42, 39, 35, 33, 28, 25, 22, 20, 15, 12, 10, 7, 4];

/** Vườn nhận đơn sỉ lịch sử: tránh các vườn mà ca E2E đăng nhập, để danh sách việc của họ không đổi. */
const WHOLESALE_FARMS = ['vuon-ly-co-thu', 'dong-tien-nha-sau', 'hong-som-co-lien'];

const BUYERS = [
  ['lichsu1', 'Vũ Thu Trang', 'Tiệm hoa Ban Mai'],
  ['lichsu2', 'Hoàng Quốc Bảo', 'Nhà hàng Vườn Xanh'],
  ['lichsu3', 'Đặng Ngọc Anh', 'Trường Mầm non Hoa Nắng'],
] as const;

/** Bộ sinh số giả ngẫu nhiên cố định để mỗi lần seed cho cùng một lịch sử. */
function rng(seed: number) {
  let state = seed;
  return (bound: number) => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return Math.floor((state / 4294967296) * bound);
  };
}

/**
 * Lịch sử giao dịch demo đã hoàn tất, rải trong khoảng 75 ngày trước hôm seed, đi qua đúng các service
 * nghiệp vụ với đồng hồ seed nên sổ ký quỹ, ví và đơn khớp nhau.
 */
export async function seedDemoHistory(app: INestApplication, clock: FixedClock, password: string) {
  const db = app.get(DataSource);
  const meta = db.getRepository(ApplicationMetadata);
  if (await meta.existsBy({ key: KEY })) return;
  const now = clock.now();
  const today = vnDate(now);
  const random = rng(20261222);
  const at = (daysAgo: number, hour: number) =>
    new Date(
      `${addDays(today, -daysAgo)}T${String(hour).padStart(2, '0')}:${String(random(60)).padStart(2, '0')}:00+07:00`,
    );

  const buyers: AuthUser[] = [];
  const addresses = new Map<string, SavedAddress>();
  for (const [index, [key, fullName, organization]] of BUYERS.entries()) {
    const email = `${key}@demo.vbloom.example`;
    const account =
      (await db.manager.findOneBy(Account, { email })) ??
      (await db.transaction((manager) =>
        app.get(AuthService).createAccount(manager, {
          email,
          fullName,
          organization,
          phone: `090000070${index + 1}`,
          password,
          role: 'member',
          status: 'active',
        }),
      ));
    const buyer = await seedAuthUser(db.manager, account);
    buyers.push(buyer);
    addresses.set(
      buyer.id,
      await db.manager.save(
        db.manager.create(SavedAddress, {
          accountId: buyer.id,
          label: 'Điểm nhận hoa',
          recipientName: fullName,
          recipientPhone: buyer.phone!,
          address: 'Điểm nhận hoa minh họa, Tây Tựu',
          ward: 'Tây Tựu',
          district: 'Bắc Từ Liêm',
          isDefault: true,
        }),
      ),
    );
  }
  const owner = async (artisanId: string) => {
    const profile = await db.manager.findOneByOrFail(ArtisanProfile, { id: artisanId });
    return seedAuthUser(
      db.manager,
      await db.manager.findOneByOrFail(Account, { id: profile.accountId }),
    );
  };

  // Thông báo của giao dịch cũ không phải việc mới: xóa sau khi dựng, giữ nguyên thông báo đã có.
  const keptNotifications = (await db.manager.find(Notification, { select: { id: true } })).map(
    ({ id }) => id,
  );
  const keptOutbox = (await db.manager.find(NotificationOutbox, { select: { id: true } })).map(
    ({ id }) => id,
  );

  try {
    await withSeedClock(db, clock, async () => {
      await seedWholesale();
      await seedRetail();
    });
    await seedTours();
  } finally {
    clock.set(now);
  }
  await db.manager.delete(NotificationOutbox, { id: Not(In(keptOutbox)) });
  await db.manager.delete(Notification, { id: Not(In(keptNotifications)) });
  await meta.save({ key: KEY, value: '1' });

  async function seedWholesale() {
    const quotes = app.get(QuotationsService);
    const orders = app.get(OrdersService);
    const payments = app.get(PaymentsService);
    const shipments = app.get(ShipmentsService);
    const fulfillment = app.get(FulfillmentService);
    const images = new DemoImages(app);
    const farms = await Promise.all(
      WHOLESALE_FARMS.map(async (slug) => {
        const profile = await db.manager.findOneByOrFail(ArtisanProfile, { slug });
        return { profile, user: await owner(profile.id) };
      }),
    );
    for (const [index, [daysAgo, stems]] of WHOLESALE.entries()) {
      const buyer = buyers[index % buyers.length]!;
      const farm = farms[index % farms.length]!;
      clock.set(at(daysAgo + 3, 8));
      const orderDay = vnDate(clock.now());
      const draft = await quotes.createDraft(buyer, {
        title: `Hoa cắt cành đợt giao ${index + 1}`,
        categoryId: farm.profile.mainCategoryId,
        quantity: stems,
        unit: 'canh',
        specification: 'Cành dài 60–70 cm, đóng bó từng 20 cành, kê khăn giữ ẩm.',
        neededOn: addDays(orderDay, 6),
        receiveMethod: 'delivery',
        deliveryAddress: 'Điểm giao tại Hà Nội',
        scope: 'targeted',
        targetArtisanSlug: farm.profile.slug,
        contactName: buyer.fullName,
        contactPhone: buyer.phone!,
        contactEmail: buyer.email,
      });
      await quotes.send(buyer, draft.id);
      await quotes.submitBid(farm.user, draft.id, {
        quantity: stems,
        unitPrice: 7000 + random(8) * 500,
        deliverableOn: addDays(orderDay, 5),
        validUntil: addDays(orderDay, 4),
      });
      const bid = await db.manager.findOneByOrFail(Bid, {
        requestId: draft.id,
        artisanId: farm.profile.id,
      });
      clock.set(at(daysAgo + 3, 14));
      const order = await orders.acceptBid(buyer, draft.id, bid.id, bid.version);
      const part = order.allocations[0]!;
      const pay = async (provider: 'vnpay' | 'momo') => {
        const intent = await payments.initiate(buyer, order.id, provider);
        await payments.simulate(buyer, intent.id);
      };
      await pay('vnpay');
      clock.set(at(daysAgo + 1, 9));
      await orders.startAllocation(farm.user, part.id);
      await shipments.pack(farm.user, part.id);
      await pay('momo');
      clock.set(at(daysAgo, 8));
      const drop = await shipments.plan(farm.user, part.id, 'farm_delivery', '08:00-11:00', stems);
      await shipments.dispatch(farm.user, drop.id);
      const { otp } = (await shipments.list(buyer, order.id)).find(({ id }) => id === drop.id)!;
      await images.replace(
        'shipment-pod',
        drop.id,
        [images.byId('review-morning-delivery')],
        'private',
      );
      await shipments.deliver(farm.user, drop.id, {
        otp: otp!,
        recipientName: buyer.fullName,
        podNotes: 'Bàn giao hoa tại Hà Nội.',
      });
      clock.set(at(daysAgo, 15));
      await fulfillment.confirm(buyer, order.id, part.id);
      // Danh sách yêu cầu xếp theo lần cập nhật: để giao dịch cũ không đứng trên các việc đang mở.
      await db.manager.update(QuotationRequest, draft.id, { updatedAt: clock.now() });
    }
  }

  async function seedRetail() {
    const cart = app.get(CartService);
    const retail = app.get(RetailService);
    const payments = app.get(PaymentsService);
    const images = new DemoImages(app);
    // Mỗi vườn một quy cách còn nhiều hàng, không gắn lô để không đụng sản lượng lô truy xuất.
    const rows = await db
      .createQueryBuilder(ProductVariant, 'v')
      .innerJoin(Product, 'p', 'p.id = v.productId')
      .innerJoin(ArtisanProfile, 'f', 'f.id = p.artisanId')
      .innerJoin(Account, 'a', 'a.id = f.accountId')
      .select('v.id', 'id')
      .addSelect('p.artisanId', 'artisanId')
      .addSelect('COALESCE(v.retailPrice, p.retailPrice)', 'price')
      .where("f.status = 'active' AND a.status = 'active' AND a.email LIKE :demo", {
        demo: '%@demo.vbloom.example',
      })
      .andWhere("p.status = 'visible' AND p.retailEnabled = true AND v.isActive = true")
      .andWhere(
        'v.stockQty > 8 AND COALESCE(v.retailPrice, p.retailPrice) BETWEEN 20000 AND 400000',
      )
      .orderBy('f.slug')
      .addOrderBy('p.slug')
      .addOrderBy('v.sku')
      .getRawMany<{ id: string; artisanId: string; price: string }>();
    const variants = [...new Map(rows.map((row) => [row.artisanId, row])).values()];
    if (!variants.length) throw new Error('Thiếu quy cách bán lẻ demo.');
    for (const [index, daysAgo] of RETAIL_DAYS.entries()) {
      const buyer = buyers[random(buyers.length)]!;
      const variant = variants[(index * 3 + random(2)) % variants.length]!;
      // Mặt hàng bán lẻ của mỗi lần seed có thể khác nhau, nên chọn số lượng theo giá trị đơn mong muốn.
      const target = 80_000 + random(8) * 40_000;
      const quantity = Math.min(8, Math.max(1, Math.round(target / Number(variant.price))));
      const address = addresses.get(buyer.id)!;
      clock.set(at(daysAgo, 7 + random(3)));
      await cart.update(buyer, { accountId: buyer.id }, { variantId: variant.id, quantity });
      const checkout = await retail.checkout(
        buyer,
        {
          revision: (await cart.list({ accountId: buyer.id })).revision,
          addressSnapshot: JSON.stringify([
            address.recipientName,
            address.recipientPhone,
            address.address,
            address.ward,
            address.district,
          ]),
          addressId: address.id,
          timeSlot: '14:00-17:00',
          paymentMethod: 'vnpay',
        },
        '127.0.0.1',
      );
      await payments.simulate(buyer, checkout.payment!.id);
      const { id } = checkout.orders[0]!;
      const seller = await owner(variant.artisanId);
      const version = async () => (await db.manager.findOneByOrFail(RetailOrder, { id })).version;
      clock.set(at(daysAgo, 12));
      await retail.advance(seller, id, await version(), 'preparing');
      await retail.advance(seller, id, await version(), 'in_transit');
      const { otp } = await retail.detail(buyer, id);
      await images.replace('retail-pod', id, [images.byId('review-morning-delivery')], 'private');
      clock.set(at(daysAgo, 16));
      await retail.deliver(seller, id, {
        version: await version(),
        otp: otp!,
        recipientName: buyer.fullName,
      });
      await retail.confirm(buyer, id, await version());
      // Nhà vườn nhập lại đúng số đã bán: tồn kho của bộ demo giữ nguyên như trước khi dựng lịch sử.
      await db.manager.increment(ProductVariant, { id: variant.id }, 'stockQty', quantity);
    }
  }

  async function seedTours() {
    const experiences = await db
      .createQueryBuilder(TourExperience, 'e')
      .innerJoin(ArtisanProfile, 'f', 'f.id = e.artisanId')
      .innerJoin(Account, 'a', 'a.id = f.accountId')
      .where("e.status = 'active' AND f.status = 'active' AND a.status = 'active'")
      .andWhere('a.email LIKE :demo', { demo: '%@demo.vbloom.example' })
      .orderBy('e.title')
      .getMany();
    if (!experiences.length) throw new Error('Thiếu trải nghiệm tham quan demo.');
    for (const [index, daysAgo] of TOUR_DAYS.entries()) {
      const experience = experiences[index % experiences.length]!;
      const used = new Set(
        (await db.manager.findBy(TourSlot, { experienceId: experience.id })).map((slot) =>
          String(slot.visitDate),
        ),
      );
      let visitDate = addDays(today, -daysAgo);
      while (used.has(visitDate)) visitDate = addDays(visitDate, -1);
      await completeDemoVisit(app, clock, {
        owner: await owner(experience.artisanId),
        buyer: buyers[random(buyers.length)]!,
        experienceId: experience.id,
        type: experience.type,
        visitDate,
        guests: 1 + random(6),
        maxGuests: 16,
      });
    }
  }
}
