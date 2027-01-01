import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { FixedClock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { Account } from '../../modules/auth/account.entity.js';
import type { AuthUser } from '../../modules/auth/auth.types.js';
import { SavedAddress } from '../../modules/auth/profile.entity.js';
import { Product, ProductVariant } from '../../modules/catalog/catalog.entities.js';
import { PaymentsService } from '../../modules/payments/payments.service.js';
import { RefundsService } from '../../modules/payments/refunds.service.js';
import { CartService } from '../../modules/retail/cart.service.js';
import { RetailService } from '../../modules/retail/retail.service.js';
import { TourExperience, TourSlot } from '../../modules/tourism/tourism.entities.js';
import { TourismService } from '../../modules/tourism/tourism.service.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { withSeedClock } from './seed-clock.js';
import { seedAuthUser } from './seed-user.js';

const KEY = 'demo-recovery-v1';
const HOUR = 3_600_000;

/**
 * Các việc đang chờ Ban quản lý để trình diễn đường ra của đơn: đơn lẻ và vé đã trả tiền rồi hủy (hai khoản
 * chờ hoàn, một khách đã khai tài khoản nhận, một khách chưa) và một vé khách báo vườn không đón. Đi qua
 * đúng service nên sổ ký quỹ, tồn kho và thông báo đều khớp.
 */
export async function seedRecoveryCases(app: INestApplication, clock: FixedClock) {
  const db = app.get(DataSource);
  const meta = db.getRepository(ApplicationMetadata);
  if (await meta.existsBy({ key: KEY })) return;
  const now = clock.now();
  const today = vnDate(now);
  const member = async (email: string) =>
    seedAuthUser(
      db.manager,
      await db.manager.findOneByOrFail(Account, { email: `${email}@demo.vbloom.example` }),
    );
  const [withoutAccount, withAccount] = [await member('khachmua1'), await member('khachmua2')];
  const tourism = app.get(TourismService);
  const payments = app.get(PaymentsService);

  try {
    await cancelledRetailOrder(app, withAccount);
    await app.get(RefundsService).saveAccount(withAccount, {
      bankCode: 'VCB',
      accountNumber: '0011000000000',
      accountHolder: 'TAI KHOAN MINH HOA',
    });

    const experiences = await db
      .createQueryBuilder(TourExperience, 'e')
      .innerJoin(ArtisanProfile, 'f', 'f.id = e.artisanId')
      .innerJoin(Account, 'a', 'a.id = f.accountId')
      .where("e.status = 'active' AND f.status = 'active' AND a.status = 'active'")
      .andWhere('a.email LIKE :demo', { demo: '%@demo.vbloom.example' })
      .orderBy('e.title')
      .getMany();
    const experience = experiences[0];
    if (!experience) throw new Error('Thiếu trải nghiệm tham quan demo.');
    const farm = await db.manager.findOneByOrFail(ArtisanProfile, { id: experience.artisanId });
    const owner = await seedAuthUser(
      db.manager,
      await db.manager.findOneByOrFail(Account, { id: farm.accountId }),
    );
    const used = new Set(
      (await db.manager.findBy(TourSlot, { experienceId: experience.id })).map((slot) =>
        String(slot.visitDate),
      ),
    );
    const freeDay = (from: string, step: 1 | -1) => {
      let day = from;
      while (used.has(day)) day = addDays(day, step);
      used.add(day);
      return day;
    };
    const paidVisit = async (buyer: AuthUser, visitDate: string) => {
      const endMinutes = 9 * 60 + experience.durationMinutes;
      const slot = await tourism.createSlot(owner, experience.id, {
        visitDate,
        startTime: '09:00',
        endTime: `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`,
        maxGuests: 12,
      });
      const { booking, payment } = await tourism.book(
        buyer,
        slot.id,
        { guests: 2, paymentMethod: 'vnpay' },
        '127.0.0.1',
      );
      await payments.simulate(buyer, payment.id);
      return tourism.detail(buyer, booking.code);
    };

    const cancelled = await paidVisit(withoutAccount, freeDay(addDays(today, 10), 1));
    await tourism.cancel(withoutAccount, cancelled.code, { version: cancelled.version });

    const missedOn = freeDay(addDays(today, -1), -1);
    await withSeedClock(db, clock, async () => {
      clock.set(new Date(`${addDays(missedOn, -2)}T10:00:00+07:00`));
      const missed = await paidVisit(withAccount, missedOn);
      clock.set(new Date(new Date(`${missedOn}T09:00:00+07:00`).getTime() + HOUR));
      await tourism.report(withAccount, missed.code, {
        version: missed.version,
        reason: 'Đến đúng giờ nhưng cổng vườn đóng, gọi điện không ai nghe máy.',
      });
    });
  } finally {
    clock.set(now);
  }
  await meta.save({ key: KEY, value: now.toISOString() });
}

async function cancelledRetailOrder(app: INestApplication, buyer: AuthUser) {
  const db = app.get(DataSource);
  const cart = app.get(CartService);
  const retail = app.get(RetailService);
  const variant = await db
    .createQueryBuilder(ProductVariant, 'v')
    .innerJoin(Product, 'p', 'p.id = v.productId')
    .innerJoin(ArtisanProfile, 'f', 'f.id = p.artisanId')
    .where("f.slug = 'hong-tay-tuu-ba-hanh' AND p.status = 'visible' AND p.retailEnabled = true")
    .andWhere('v.isActive = true AND v.stockQty > 8')
    .andWhere('COALESCE(v.retailPrice, p.retailPrice) > 0')
    .orderBy('v.sku')
    .getOneOrFail();
  const addresses = db.getRepository(SavedAddress);
  const address =
    (await addresses.findOneBy({ accountId: buyer.id })) ??
    (await addresses.save(
      addresses.create({
        accountId: buyer.id,
        label: 'Điểm nhận hoa',
        recipientName: buyer.fullName,
        recipientPhone: buyer.phone ?? '0900000202',
        address: 'Nhà văn hóa Tây Tựu',
        ward: 'Tây Tựu',
        district: 'Bắc Từ Liêm',
        isDefault: true,
      }),
    ));
  await cart.update(buyer, { accountId: buyer.id }, { variantId: variant.id, quantity: 2 });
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
      timeSlot: '08:00-11:00',
      paymentMethod: 'vnpay',
    },
    '127.0.0.1',
  );
  await app.get(PaymentsService).simulate(buyer, checkout.payment!.id);
  for (const { id } of checkout.orders) {
    const { version } = await retail.detail(buyer, id);
    await retail.cancel(buyer, id, version, 'Đổi ngày tổ chức nên không cần hoa nữa.');
  }
}
