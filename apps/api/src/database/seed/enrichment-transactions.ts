import { seedAuthUser } from './seed-user.js';
import { Order } from '../../modules/orders/order.entities.js';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { Account } from '../../modules/auth/account.entity.js';
import { AuthService } from '../../modules/auth/auth.service.js';
import type { AuthUser } from '../../modules/auth/auth.types.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { FlowerCategory, Product } from '../../modules/catalog/catalog.entities.js';
import { OrdersService } from '../../modules/orders/orders.service.js';
import { Bid, QuotationRequest } from '../../modules/quotations/quotation.entities.js';
import { QuotationsService } from '../../modules/quotations/quotations.service.js';
import { Batch } from '../../modules/traceability/traceability.entities.js';
import {
  acceptsNewOrders,
  batchCapacity,
  readyForDelivery,
} from '../../modules/traceability/batch-rules.js';

/** Tạo tình huống bằng lệnh thật: không INSERT trực tiếp trạng thái báo giá/đơn. */
export async function enrichTransactions(app: INestApplication, password: string) {
  const database = app.get(DataSource);
  const accounts = database.getRepository(Account);
  const profiles = database.getRepository(ArtisanProfile);
  const requests = database.getRepository(QuotationRequest);
  const quotations = app.get(QuotationsService);
  const orders = app.get(OrdersService);
  const today = vnDate(app.get(Clock).now());
  const buyers: Account[] = [];
  for (const [index, [key, fullName, organization]] of [
    ['khachsan', 'Nguyễn Hà My', 'Khách sạn Mùa Hoa'],
    ['sukien', 'Trần Đức Anh', 'Sự kiện Bốn Mùa'],
    ['hoatuoi', 'Lê Minh Ngọc', 'Đầu mối Hoa Sớm'],
  ].entries()) {
    const email = `${key}@demo.vbloom.example`;
    let account = await accounts.findOneBy({ email });
    if (!account)
      account = await database.transaction((manager) =>
        app.get(AuthService).createAccount(manager, {
          email,
          fullName: fullName!,
          organization,
          phone: `090000050${index + 1}`,
          password,
          role: 'member',
          status: 'active',
        }),
      );
    buyers.push(account);
  }
  const categories = await database
    .getRepository(FlowerCategory)
    .find({ order: { position: 'ASC' } });
  for (let n = 0; n < 12; n++) {
    const category = categories[n % 11]!;
    const title = `${category.name} cho ${n < 6 ? 'hội nghị' : 'không gian đón khách'} ${n + 1}`;
    const oldTitle = `Demo mở rộng: ${title.toLowerCase()}`;
    if (await requests.existsBy([{ title }, { title: oldTitle }])) continue;
    const buyer = await seedAuthUser(database.manager, buyers[n % buyers.length]!);
    const quantity = 800 + n * 100;
    const draft = await quotations.createDraft(buyer, {
      title,
      categoryId: category.id,
      specification:
        'Hoa cắt cành cùng màu, cành thẳng 55–75 cm, nụ vừa hé. Bó 20 cành, giấy gói mộc, giữ gốc ẩm.',
      quantity,
      unit: 'canh',
      neededOn: addDays(today, 21),
      receiveMethod: n % 2 === 0 ? 'pickup' : 'delivery',
      deliveryAddress: n % 2 === 0 ? null : 'Địa điểm giao tại Hà Nội, xác nhận khi chốt yêu cầu',
      scope: 'general',
      contactName: buyer.fullName,
      contactPhone: buyer.phone,
      contactEmail: buyer.email,
    });
    const phase = n % 6;
    if (phase === 0) continue;
    await quotations.send(buyer, draft.id);
    if (phase === 1) continue;
    const candidates = await profiles.findBy({ mainCategoryId: category.id, publicReady: true });
    let seller: AuthUser | undefined;
    let sellerProfile: ArtisanProfile | undefined;
    for (const candidate of candidates) {
      const account = await accounts.findOneByOrFail({ id: candidate.accountId });
      if (account.status === 'active' && account.email.endsWith('@demo.vbloom.example')) {
        seller = await seedAuthUser(database.manager, account);
        sellerProfile = candidate;
        break;
      }
    }
    if (!seller || !sellerProfile) throw new Error(`Thiếu nhà vườn demo phù hợp ${category.name}`);
    await quotations.submitBid(seller, draft.id, {
      unitPrice: 4000 + n * 500,
      quantity,
      deliverableOn: addDays(today, 14),
      validUntil: addDays(today, 10),
      note: 'Có thể giao đủ lô đồng màu; giá gồm bó và giấy gói, phí vận chuyển thỏa thuận riêng.',
    });
    if (phase === 2) continue;
    const bid = await database
      .getRepository(Bid)
      .findOneByOrFail({ requestId: draft.id, artisanId: sellerProfile.id });
    const order = await orders.acceptBid(buyer, draft.id, bid.id, bid.version);
    await database.getRepository(Order).update(order.id, { status: null, depositDueAt: null });
    if (phase === 3) continue;
    const allocation = order.allocations[0]!;
    await orders.startAllocation(seller, allocation.id);
    await orders.addProgress(
      seller,
      allocation.id,
      'Đã kiểm tra quy cách cành và chuẩn bị khu phân loại.',
    );
    const publishedBatches = await database
      .createQueryBuilder(Batch, 'b')
      .innerJoin(Product, 'p', 'p.id = b.productId')
      .where('b.artisanId = :artisanId AND p.categoryId = :categoryId', {
        artisanId: sellerProfile.id,
        categoryId: category.id,
      })
      .andWhere("b.status = 'published' AND COALESCE(b.expectedUnit, p.unit) = 'canh'")
      .orderBy('b.createdAt', 'ASC')
      .addOrderBy('b.code', 'ASC')
      .getMany();
    const deliveryQty = n === 11 ? quantity - 40 : quantity;
    // Phần việc giao ngay phải có thể thu hôm nay, kể cả khi hợp đồng hẹn muộn hơn.
    const batch = publishedBatches.find(
      (item) =>
        acceptsNewOrders(item, today) &&
        readyForDelivery(item, phase === 5 ? today : allocation.committedOn) &&
        (batchCapacity(item).availableQty ?? 0) >= deliveryQty,
    );
    if (batch) {
      await orders.linkBatches(seller, allocation.id, {
        items: [{ batchId: batch.id, allocatedQty: deliveryQty }],
      });
    }
    if (phase === 4) continue;
    await orders.deliver(seller, allocation.id, {
      deliveredOn: today,
      deliveredQty: deliveryQty,
      shortfallReason: n === 11 ? 'Loại bỏ 40 cành xây xước khi phân loại.' : null,
    });
    await orders.confirmReceived(buyer, allocation.id);
  }
}
