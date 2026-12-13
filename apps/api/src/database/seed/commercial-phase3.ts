import { seedAuthUser } from './seed-user.js';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { Account } from '../../modules/auth/account.entity.js';
import { SavedAddress } from '../../modules/auth/profile.entity.js';
import { MessagingService } from '../../modules/messaging/messaging.service.js';
import { QuotationsService } from '../../modules/quotations/quotations.service.js';
import { ReviewsService } from '../../modules/reviews/reviews.service.js';
import { RetailDisputeService } from '../../modules/retail/retail-disputes.service.js';
import { CartService } from '../../modules/retail/cart.service.js';
import {
  RetailSettlementService,
  type RetailOrderRow,
} from '../../modules/retail/retail-settlement.service.js';
import { RetailService } from '../../modules/retail/retail.service.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { DemoImages } from './generated-assets.js';

export async function seedCommercialPhase3(app: INestApplication) {
  const db = app.get(DataSource);
  const meta = db.getRepository(ApplicationMetadata);
  const key = 'demo-commercial-phase3-v1';
  if (await meta.existsBy({ key })) return;
  const now = app.get(Clock).now();
  const today = vnDate(now);
  const accounts = db.getRepository(Account);
  const buyer = await seedAuthUser(
    db.manager,
    await accounts.findOneByOrFail({ email: 'khachmua1@demo.vbloom.example' }),
  );
  const addresses = db.getRepository(SavedAddress);
  const address =
    (await addresses.findOneBy({ accountId: buyer.id, isDefault: true })) ??
    (await addresses.save(
      addresses.create({
        accountId: buyer.id,
        label: 'Điểm nhận hoa',
        recipientName: buyer.fullName,
        recipientPhone: buyer.phone ?? '0900000201',
        address: 'Nhà văn hóa Tây Tựu',
        ward: 'Tây Tựu',
        district: 'Bắc Từ Liêm',
        isDefault: true,
      }),
    ));

  const cart = app.get(CartService);
  const retail = app.get(RetailService);
  const retailDisputes = app.get(RetailDisputeService);
  const accounting = app.get(RetailSettlementService);
  const reviews = app.get(ReviewsService);
  const images = new DemoImages(app);
  const variants = await db.query<{ id: string; artisanId: string; isSample: boolean }[]>(
    `SELECT DISTINCT ON (p."artisanId") v.id,p."artisanId",(v.unit = 'hop' AND p."isSampleBox") AS "isSample"
     FROM product_variants v JOIN products p ON p.id = v."productId" JOIN artisan_profiles f ON f.id = p."artisanId"
     WHERE f.slug IN ('vuon-cuc-ong-lam','hong-tay-tuu-ba-hanh','vuon-ly-co-thu','hong-som-co-lien')
       AND p.status = 'visible' AND p."retailEnabled" AND v."isActive" AND v."stockQty" > 4
     ORDER BY p."artisanId",(v.unit = 'hop' AND p."isSampleBox") DESC,v."retailPrice",v.id`,
  );
  variants.sort((a, b) => Number(b.isSample) - Number(a.isSample));
  for (const row of variants.slice(0, 2))
    await cart.update(buyer, { accountId: buyer.id }, { variantId: row.id, quantity: 1 });
  if (variants.length >= 2) {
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
        paymentMethod: 'cod',
      },
      '127.0.0.1',
    );
    const orders = await db.query<RetailOrderRow[]>(
      'SELECT * FROM retail_orders WHERE "checkoutGroupId" = $1 ORDER BY "isSampleOrder" DESC,id',
      [checkout.checkoutGroupId],
    );
    const sample = orders[0]!;
    const inProgress = orders[1]!;
    await db.transaction(async (manager) => {
      await accounting.transition(manager, sample, 'preparing', null);
      await accounting.transition(manager, { ...sample, status: 'preparing' }, 'in_transit', null);
      await manager.query(
        'UPDATE retail_orders SET "deliveredAt"=$2,"inspectionEndsAt"=$3,"recipientName"=$4 WHERE id=$1',
        [sample.id, now, new Date(now.getTime() + 24 * 60 * 60_000), buyer.fullName],
      );
      await accounting.captureCod(manager, sample, buyer.id);
      await accounting.transition(manager, { ...sample, status: 'in_transit' }, 'delivered', null);
      await retail.complete(manager, { ...sample, status: 'delivered' }, buyer.id);
      await accounting.transition(manager, inProgress, 'preparing', null);
    });
    const photo = images.optional('review-morning-delivery');
    if (photo) await images.replace('retail-pod', sample.id, [photo], 'private');
    await reviews.create(buyer, {
      retailOrderId: sample.id,
      overallRating: 5,
      freshnessRating: 5,
      packagingRating: 5,
      timelinessRating: 5,
      comment: 'Hộp mẫu được phân loại theo màu, giữ ẩm tốt khi giao.',
    });
  }

  const farms = await Promise.all(
    ['vuon-cuc-ong-lam', 'hong-tay-tuu-ba-hanh'].map(async (slug) => {
      const profile = await db.manager.findOneByOrFail(ArtisanProfile, { slug });
      return {
        profile,
        user: await seedAuthUser(
          db.manager,
          await accounts.findOneByOrFail({ id: profile.accountId }),
        ),
      };
    }),
  );
  const [first, second] = farms as [(typeof farms)[number], (typeof farms)[number]];
  const quotes = app.get(QuotationsService);
  const draft = await quotes.createDraft(buyer, {
    title: 'Cúc cắt cành và cây hồng giống',
    lineItems: [
      {
        categoryId: first.profile.mainCategoryId,
        title: 'Cúc vàng cắt cành',
        quantity: 3000,
        unit: 'canh',
        specNote: 'Cành dài 65 cm, đóng bó 20 cành.',
      },
      {
        categoryId: second.profile.mainCategoryId,
        title: 'Cây hồng giống Tây Tựu',
        quantity: 200,
        unit: 'cay',
        specNote: 'Bầu còn ẩm, có thẻ ghi giống theo khay.',
      },
    ],
    neededOn: addDays(today, 12),
    deliveryTimeSlot: '04:00-07:00',
    receiveMethod: 'farm_delivery',
    deliveryAddress: 'Điểm tập kết hoa tại Tây Tựu, Hà Nội',
    scope: 'general',
    contactName: buyer.fullName,
    contactPhone: buyer.phone,
    contactEmail: buyer.email,
  });
  const request = await quotes.send(buyer, draft.id);
  const [stems, seedlings] = request.lineItems;
  const bid = await quotes.submitBid(first.user, draft.id, {
    unitPrice: 4000,
    quantity: 2000,
    deliverableOn: addDays(today, 10),
    validUntil: addDays(today, 5),
    lineItems: [{ rfqLineItemId: stems!.id, maxQuantity: 2000, unitPrice: 4000 }],
  });
  await quotes.submitBid(second.user, draft.id, {
    unitPrice: 4400,
    quantity: 1000,
    deliverableOn: addDays(today, 11),
    validUntil: addDays(today, 5),
    lineItems: [
      { rfqLineItemId: stems!.id, maxQuantity: 1000, unitPrice: 4400 },
      { rfqLineItemId: seedlings!.id, maxQuantity: 200, unitPrice: 18000 },
    ],
  });
  const inbox = app.get(MessagingService);
  const inquiry = await inbox.open(buyer, {
    contextType: 'farm_inquiry',
    contextId: second.profile.id,
  });
  const [product] = await db.query<{ id: string }[]>(
    'SELECT id FROM products WHERE "artisanId"=$1 AND status=\'visible\' ORDER BY featured DESC,id LIMIT 1',
    [second.profile.id],
  );
  await inbox.send(second.user, inquiry!.id, {
    body: 'Vườn gửi mẫu hoa đang bán. Bạn muốn nhận bó hay cây giống ạ?',
    ...(product ? { card: { type: 'product', id: product.id } } : {}),
  });
  const thread = await inbox.open(buyer, {
    contextType: 'rfq_thread',
    contextId: draft.id,
    artisanId: first.profile.id,
  });
  await inbox.send(first.user, thread!.id, {
    body: 'Vườn có thể giữ 2.000 cành cho chuyến sáng. Đây là chào giá của vườn.',
    card: { type: 'bid', id: bid.myBid!.id },
  });

  const [cucVariant] = await db.query<{ id: string }[]>(
    'SELECT v.id FROM product_variants v JOIN products p ON p.id=v."productId" ' +
      'JOIN artisan_profiles f ON f.id=p."artisanId" ' +
      'WHERE f.slug=$1 AND p.status=$2 AND (p."retailEnabled" OR p."isSampleBox") ' +
      'AND v."isActive" AND COALESCE(v."retailPrice",p."retailPrice")>0 AND v."stockQty">0 ' +
      'ORDER BY v."stockQty" DESC,v.id LIMIT 1',
    ['vuon-cuc-ong-lam', 'visible'],
  );
  if (cucVariant) {
    await cart.update(buyer, { accountId: buyer.id }, { variantId: cucVariant.id, quantity: 1 });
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
        paymentMethod: 'cod',
      },
      '127.0.0.1',
    );
    const [order] = await db.query<RetailOrderRow[]>(
      'SELECT * FROM retail_orders WHERE "checkoutGroupId"=$1 AND "artisanId"=$2 ORDER BY id LIMIT 1',
      [checkout.checkoutGroupId, first.profile.id],
    );
    if (order) {
      await db.transaction(async (manager) => {
        await accounting.transition(manager, order, 'preparing', null);
        await accounting.transition(manager, { ...order, status: 'preparing' }, 'in_transit', null);
        await manager.query(
          'UPDATE retail_orders SET "deliveredAt"=$2,"inspectionEndsAt"=$3,"recipientName"=$4 WHERE id=$1',
          [order.id, now, new Date(now.getTime() + 24 * 60 * 60_000), buyer.fullName],
        );
        await accounting.captureCod(manager, order, buyer.id);
        await accounting.transition(manager, { ...order, status: 'in_transit' }, 'delivered', null);
        await retail.complete(manager, { ...order, status: 'delivered' }, buyer.id);
      });
      await reviews.create(buyer, {
        retailOrderId: order.id,
        overallRating: 5,
        freshnessRating: 5,
        packagingRating: 5,
        timelinessRating: 5,
        comment: 'Cúc tươi, bó chắc và giao đúng khung giờ.',
      });

      // Giữ một đơn ở bước kiểm nhận để các trang khiếu nại bán lẻ có dữ liệu minh họa thật.
      await cart.update(buyer, { accountId: buyer.id }, { variantId: cucVariant.id, quantity: 1 });
      const disputeCheckout = await retail.checkout(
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
          paymentMethod: 'cod',
        },
        '127.0.0.1',
      );
      const [disputeOrder] = await db.query<RetailOrderRow[]>(
        'SELECT * FROM retail_orders WHERE "checkoutGroupId"=$1 AND "artisanId"=$2 ORDER BY id LIMIT 1',
        [disputeCheckout.checkoutGroupId, first.profile.id],
      );
      if (disputeOrder) {
        await db.transaction(async (manager) => {
          await accounting.transition(manager, disputeOrder, 'preparing', null);
          await accounting.transition(
            manager,
            { ...disputeOrder, status: 'preparing' },
            'in_transit',
            null,
          );
          await manager.query(
            'UPDATE retail_orders SET "deliveredAt"=$2,"inspectionEndsAt"=$3,"recipientName"=$4 WHERE id=$1',
            [disputeOrder.id, now, new Date(now.getTime() + 24 * 60 * 60_000), buyer.fullName],
          );
          await accounting.captureCod(manager, disputeOrder, buyer.id);
          await accounting.transition(
            manager,
            { ...disputeOrder, status: 'in_transit' },
            'delivered',
            null,
          );
        });
        const dispute = await retailDisputes.draft(buyer, disputeOrder.id, {
          reason: 'wilted_or_poor_quality',
          requestedRemedy: 'partial_refund',
          requestedRefundVnd: '30000',
          description: 'Tình huống minh họa: một số cành cúc bị dập khi nhận hàng.',
        });
        await images.replace(
          'retail-dispute-buyer',
          dispute.id,
          [images.byId('review-crate-cuc')],
          'private',
        );
        await retailDisputes.submit(buyer, dispute.id, dispute.version);
      }
    }
  }
  await meta.save({ key, value: now.toISOString() });
}
