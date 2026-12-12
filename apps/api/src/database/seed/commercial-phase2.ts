import { seedAuthUser } from './seed-user.js';
import sharp from 'sharp';
import { MediaService } from '../../modules/media/media.service.js';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { Account, type Role } from '../../modules/auth/account.entity.js';
import { AuthService } from '../../modules/auth/auth.service.js';
import type { AuthUser } from '../../modules/auth/auth.types.js';
import { DisputesService } from '../../modules/disputes/disputes.service.js';
import { ShipmentsService } from '../../modules/logistics/shipments.service.js';
import { FulfillmentService } from '../../modules/orders/fulfillment.service.js';
import { OrdersService } from '../../modules/orders/orders.service.js';
import { Bid } from '../../modules/quotations/quotation.entities.js';
import { QuotationsService } from '../../modules/quotations/quotations.service.js';
import { SupplyPlanService } from '../../modules/orders/supply-plan.service.js';
import { PaymentsService } from '../../modules/payments/payments.service.js';
import { PayoutsService } from '../../modules/payments/payouts.service.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { DemoImages } from './generated-assets.js';

const accounts: [Role, string][] = [
  ['moderator', 'Đỗ Mai Linh · Kiểm duyệt'],
  ['coordinator', 'Nguyễn Hải Nam · Điều phối'],
  ['finance_admin', 'Trần Hà Vy · Tài chính'],
  ['super_admin', 'Lê Minh Hoàng · Quản trị'],
  ['shipper', 'Phạm Đức Dũng · Xe lạnh'],
];

export async function seedCommercialPhase2(app: INestApplication, password: string) {
  const db = app.get(DataSource);
  const meta = db.getRepository(ApplicationMetadata);
  const key = 'demo-commercial-phase2-v1';
  if (await meta.existsBy({ key })) return;
  const auth = app.get(AuthService);
  const staff = new Map<Role, AuthUser>();
  const asUser = (account: Account) => seedAuthUser(db.manager, account);
  for (const [role, fullName] of accounts) {
    const email = `${role.replaceAll('_', '-')}@demo.vbloom.example`;
    const account =
      (await db.manager.findOneBy(Account, { email })) ??
      (await db.transaction((manager) =>
        auth.createAccount(manager, {
          email,
          fullName,
          status: 'active',
          role,
          phone: '0900000420',
          password,
        }),
      ));
    staff.set(role, await asUser(account));
  }
  const profiles = await Promise.all(
    ['vuon-cuc-ong-lam', 'hong-tay-tuu-ba-hanh', 'vuon-ly-co-thu', 'dong-tien-nha-sau'].map(
      (slug) => db.manager.findOneByOrFail(ArtisanProfile, { slug }),
    ),
  );
  const farms = await Promise.all(
    profiles.map(async (profile) =>
      asUser(await db.manager.findOneByOrFail(Account, { id: profile.accountId })),
    ),
  );
  const buyer = await asUser(
    await db.manager.findOneByOrFail(Account, { email: 'khachmua1@demo.vbloom.example' }),
  );
  const buyer2 = await asUser(
    await db.manager.findOneByOrFail(Account, { email: 'khachmua2@demo.vbloom.example' }),
  );
  await db.query(
    `INSERT INTO business_profiles ("accountId","companyName","taxCode","billingAddress","invoiceEmail")
      VALUES ($1,'Công ty Hoa Sớm Tây Tựu (minh họa)','0100000000','Địa chỉ xuất chứng từ minh họa, Hà Nội',$2)
      ON CONFLICT ("accountId") DO NOTHING`,
    [buyer.id, buyer.email],
  );
  for (const profile of profiles) {
    if (!profile.bankAccountNumber)
      await db.manager.update(ArtisanProfile, profile.id, {
        bankCode: 'VCB',
        bankAccountNumber: '0000000000',
        bankAccountHolder: 'TAI KHOAN MINH HOA',
      });
  }
  const payments = app.get(PaymentsService);
  const shipments = app.get(ShipmentsService);
  const fulfillment = app.get(FulfillmentService);
  const disputes = app.get(DisputesService);
  const quotes = app.get(QuotationsService);
  const orders = app.get(OrdersService);
  const supply = app.get(SupplyPlanService);
  const images = new DemoImages(app);
  const today = vnDate(app.get(Clock).now());
  async function create(title: string, customer: AuthUser, indices: number[]) {
    const first = profiles[indices[0]!]!;
    const draft = await quotes.createDraft(customer, {
      title,
      categoryId: first.mainCategoryId,
      quantity: 1000 * indices.length,
      unit: 'canh',
      specification:
        'Dữ liệu minh họa Tây Tựu. Cành dài 60–70 cm, đóng bó từng 20 cành, kê khăn giữ ẩm.',
      neededOn: addDays(today, 12),
      receiveMethod: 'delivery',
      deliveryAddress: 'Điểm giao minh họa tại Hà Nội',
      scope: indices.length === 1 ? 'targeted' : 'general',
      targetArtisanSlug: indices.length === 1 ? first.slug : undefined,
      contactName: customer.fullName,
      contactPhone: customer.phone,
      contactEmail: customer.email,
    });
    await quotes.send(customer, draft.id);
    const bids = [];
    for (const index of indices) {
      await quotes.submitBid(farms[index]!, draft.id, {
        quantity: 1000,
        unitPrice: 10000 + index * 500,
        deliverableOn: addDays(today, 10),
        validUntil: addDays(today, 5),
      });
      bids.push(
        await db.manager.findOneByOrFail(Bid, {
          requestId: draft.id,
          artisanId: profiles[index]!.id,
        }),
      );
    }
    if (bids.length === 1)
      return orders.acceptBid(customer, draft.id, bids[0]!.id, bids[0]!.version);
    const coordinator = staff.get('coordinator')!;
    await quotes.requestCoordination(customer, draft.id);
    const plan = await supply.createPlan(coordinator, draft.id, {
      lines: bids.map((bid) => ({ bidId: bid.id, quantity: bid.quantity })),
    });
    const sent = await supply.sendPlan(coordinator, plan.id, plan.version);
    return orders.acceptPlan(customer, draft.id, sent.id, sent.version, false);
  }
  async function fund(customer: AuthUser, orderId: string, provider: 'vnpay' | 'momo') {
    const panel = await payments.panel(customer, orderId);
    if (!panel?.due || BigInt(panel.due.amountVnd) === 0n) return;
    const intent = await payments.initiate(customer, orderId, provider);
    await payments.simulate(customer, intent.id);
  }
  const awaiting = await create('Cúc pha lê chờ đặt cọc', buyer, [0]);
  const proof = await payments.initiate(buyer, awaiting.id, 'manual_bank');
  const receipt = await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480">
    <rect width="800" height="480" fill="#f5f2e9"/>
    <rect x="36" y="36" width="728" height="408" rx="18" fill="#fff" stroke="#31594c"/>
    <g font-family="sans-serif" fill="#213a31">
      <text x="80" y="118" font-size="40">vBloom · BIÊN LAI MẪU</text>
      <text x="80" y="188" font-size="23">Dữ liệu minh họa · Không chuyển tiền</text>
      <text x="80" y="256" font-size="28">${BigInt(proof.amountVnd).toLocaleString('vi-VN')} VND</text>
      <text x="80" y="316" font-size="23">${proof.paymentRef}</text>
      <text x="80" y="386" font-size="20">Chuyển khoản giả lập · Tây Tựu</text>
    </g>
  </svg>`),
  )
    .jpeg()
    .toBuffer();
  await app.get(MediaService).upload(
    buyer,
    'payment-bank-proof',
    proof.id,
    [
      {
        originalname: 'bien-lai-minh-hoa.jpg',
        mimetype: 'image/jpeg',
        size: receipt.length,
        buffer: receipt,
      },
    ],
    'Biên lai chuyển khoản minh họa',
  );

  const cold = await create('Xe lạnh gom hoa ba nhà vườn', buyer2, [3, 1, 2]);
  await fund(buyer2, cold.id, 'momo');
  for (const part of cold.allocations) {
    const grower = farms[profiles.findIndex((profile) => profile.slug === part.artisan?.slug)]!;
    await orders.startAllocation(grower, part.id);
    await shipments.pack(grower, part.id);
  }
  await fund(buyer2, cold.id, 'vnpay');
  await shipments.manifest(
    staff.get('coordinator')!,
    cold.id,
    cold.allocations.map((part) => part.id),
    '04:00-07:00',
    staff.get('shipper')!.id,
  );

  for (const [title, index, state] of [
    ['Hoa hồng đang kiểm nhận', 1, 'delivered'],
    ['Cúc giao đủ và đã quyết toán', 0, 'completed'],
    ['Khiếu nại chất lượng hoa cúc', 0, 'disputed'],
  ] as const) {
    const order = await create(title, buyer, [index]);
    const farm = farms[index]!;
    const part = order.allocations[0]!;
    await fund(buyer, order.id, 'vnpay');
    await orders.startAllocation(farm, part.id);
    await shipments.pack(farm, part.id);
    await fund(buyer, order.id, 'momo');
    const drop = await shipments.plan(farm, part.id, 'farm_delivery', '08:00-11:00', 1000);
    await shipments.dispatch(farm, drop.id);
    const delivery = (await shipments.list(buyer, order.id)).find(({ id }) => id === drop.id)!;
    const asset = images.byId('review-morning-delivery');
    await images.replace('shipment-pod', drop.id, [asset], 'private');
    await shipments.deliver(farm, drop.id, {
      otp: delivery.otp!,
      recipientName: buyer.fullName,
      podNotes: 'Bàn giao hoa minh họa tại Hà Nội.',
    });
    if (state === 'completed') {
      await fulfillment.confirm(buyer, order.id, part.id);
      await payments.requestVat(buyer, order.id);
      await app.get(PayoutsService).request(farm, '500000');
    }
    if (state === 'disputed') {
      const claim = await disputes.draft(buyer, order.id, part.id, {
        reason: 'wilted_or_poor_quality',
        requestedRemedy: 'partial_refund',
        requestedRefundVnd: '3000000',
        description:
          'Tình huống minh họa. Một phần hoa ly thiếu độ tươi ở lúc mở thùng, cần BQL hỗ trợ đối chiếu.',
      });
      await images.replace(
        'dispute-buyer',
        claim!.id,
        [images.byId('review-unpack-cattuong')],
        'private',
      );
      await disputes.submit(buyer, claim!.id, claim!.version);
    }
  }
  await meta.save({
    key,
    value: 'Đơn sỉ minh họa, ký quỹ, xe lạnh, kiểm nhận, quyết toán và khiếu nại.',
  });
}
