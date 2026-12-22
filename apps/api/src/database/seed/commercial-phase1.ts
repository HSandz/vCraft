import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { Account } from '../../modules/auth/account.entity.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { Product, ProductVariant } from '../../modules/catalog/catalog.entities.js';
import type { WholesaleTier } from '../../modules/catalog/catalog.entities.js';
import { Allocation, Order } from '../../modules/orders/order.entities.js';
import { QuotationRequest } from '../../modules/quotations/quotation.entities.js';
import { FarmMetricsService } from '../../modules/reviews/farm-metrics.service.js';
import { unitName } from '../../modules/quotations/request-format.js';
import { Review } from '../../modules/reviews/review.entities.js';
import { Batch } from '../../modules/traceability/traceability.entities.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { DemoImages } from './generated-assets.js';

const COMMERCIAL_MARKER = 'demo-commercial-phase1-v1';

export const STOREFRONT_HEROES: Readonly<Record<string, string>> = {
  'vuon-cuc-ong-lam': 'storefront-cuc-dawn',
  'hong-tay-tuu-ba-hanh': 'storefront-hong-greenhouse',
  'vuon-ly-co-thu': 'storefront-ly-mist',
  'dong-tien-nha-sau': 'storefront-mixed-terrace',
};

const EXTRA_PRODUCT_GALLERY: Readonly<Record<number, { sample?: string; retail?: string }>> = {
  0: { sample: 'sample-box-cuc' },
  1: { sample: 'sample-box-hong' },
  2: { sample: 'sample-box-ly' },
  5: { retail: 'retail-bouquet-cattuong' },
  7: { retail: 'retail-bouquet-hoami' },
  10: { sample: 'sample-box-mixed' },
};

export function extraAssetForDemoProduct(
  categoryIndex: number,
  productIndex: number,
  images: DemoImages,
) {
  const slot = EXTRA_PRODUCT_GALLERY[categoryIndex];
  if (!slot) return null;
  const assetId = productIndex === 0 ? (slot.sample ?? slot.retail) : slot.retail;
  return assetId ? (images.optional(assetId) ?? null) : null;
}

const REVIEW_SAMPLES: {
  overall: number;
  freshness: number;
  packaging: number;
  timeliness: number;
  comment: string;
  reply: string | null;
  photos: string[];
}[] = [
  {
    overall: 5,
    freshness: 5,
    packaging: 5,
    timeliness: 5,
    comment:
      'Hoa cắt sáng sớm còn đọng sương, bọc giấy kraft kỹ, nụ đồng đều đúng kích thước đặt. Cửa hàng nhập về cắm bình trưng bày giữ tươi suốt 6 ngày.',
    reply:
      'Cảm ơn anh/chị đã tin chọn hoa tại vườn! Vụ tới vườn tiếp tục cắt lô mới vào sáng thứ Tư hàng tuần ạ.',
    photos: ['review-crate-cuc'],
  },
  {
    overall: 5,
    freshness: 5,
    packaging: 5,
    timeliness: 4,
    comment:
      'Hồng cứng cành, lá xanh mướt không bị dập cánh dù vận chuyển xa. Đóng xô giữ ẩm cẩn thận nên về shop xử lý rất nhanh.',
    reply:
      'Vườn rất vui vì lô hồng hợp ý shop. Mong được đồng hành tiếp trong các đơn sự kiện sắp tới.',
    photos: ['review-buckets-hong', 'review-wedding-arch'],
  },
  {
    overall: 5,
    freshness: 5,
    packaging: 4,
    timeliness: 5,
    comment:
      'Ly tai to, nụ căng đúng độ hé nên trang trí sảnh khách sạn nở rộ đúng khai mạc. Giao trước giờ hẹn 20 phút, rất chuyên nghiệp.',
    reply: null,
    photos: ['review-event-ly'],
  },
  {
    overall: 4,
    freshness: 5,
    packaging: 4,
    timeliness: 4,
    comment:
      'Màu đồng tiền tươi sáng, ít cánh gãy khi mở thùng. Có thể cải thiện thêm lớp lót cổ bông cho lô đi tỉnh, còn chất lượng hoa rất ổn.',
    reply:
      'Cảm ơn góp ý của shop! Nhà vườn đã bổ sung thêm vòng giấy bảo vệ cổ bông cho đơn đóng thùng từ tuần này.',
    photos: ['review-shop-dongtien'],
  },
  {
    overall: 5,
    freshness: 5,
    packaging: 5,
    timeliness: 5,
    comment:
      'Cát tường cánh kép dày, thân chắc, màu hồng phấn đúng bảng mẫu gửi trước khi chốt đơn. Khách lẻ tại tiệm rất khen.',
    reply:
      'Rất cảm ơn chị đã phản hồi hình thực tế! Cần ghép thêm tông trắng kem chị nhắn sớm để vườn giữ luống nhé.',
    photos: ['review-unpack-cattuong'],
  },
  {
    overall: 5,
    freshness: 4,
    packaging: 5,
    timeliness: 5,
    comment:
      'Cúc họa mi đầu mùa bông đều, bó chặt tay, về quán cắm bình gốm trông rất tự nhiên và giữ nước tốt.',
    reply: null,
    photos: ['review-vase-hoami'],
  },
  {
    overall: 4,
    freshness: 5,
    packaging: 4,
    timeliness: 4,
    comment:
      'Giao hàng đúng hẹn sáng sớm, phân loại rành mạch theo từng bó 20 cành giúp đội cắm tiệc kiểm đếm nhanh.',
    reply: null,
    photos: ['review-morning-delivery'],
  },
];

function roundThousand(price: number): number {
  return Math.max(1000, Math.round(price / 500) * 500);
}

function buildWholesaleTiers(basePrice: number): WholesaleTier[] {
  return [
    { minQty: 20, unitPrice: roundThousand(basePrice * 0.92) },
    { minQty: 50, unitPrice: roundThousand(basePrice * 0.85) },
  ];
}

export async function seedCommercialPhase1(
  app: INestApplication,
  images: DemoImages,
  log: (message: string) => void = () => undefined,
): Promise<void> {
  const database = app.get(DataSource);
  const metadata = database.getRepository(ApplicationMetadata);
  if (await metadata.existsBy({ key: COMMERCIAL_MARKER })) return;

  const now = app.get(Clock).now();
  const profilesRepo = database.getRepository(ArtisanProfile);
  const productsRepo = database.getRepository(Product);
  const variantsRepo = database.getRepository(ProductVariant);
  const batchesRepo = database.getRepository(Batch);

  const activeAccounts = await database.getRepository(Account).findBy({ status: 'active' });
  const activeAccountIds = new Set(activeAccounts.map((a) => a.id));
  const activeProfiles = (await profilesRepo.find({ order: { slug: 'ASC' } })).filter(
    (p) => p.status === 'active' && p.publicReady && activeAccountIds.has(p.accountId),
  );

  let featuredTotal = 0;
  let variantTotal = 0;
  let sampleMarked = 0;

  for (const profile of activeProfiles) {
    const visibleProducts = await productsRepo.find({
      where: { artisanId: profile.id, status: 'visible' },
      order: { createdAt: 'ASC', id: 'ASC' },
    });

    for (const [index, product] of visibleProducts.entries()) {
      let dirty = false;
      const shouldFeature = index < 4;
      if (shouldFeature && !product.featured) {
        product.featured = true;
        dirty = true;
      }
      if (shouldFeature) featuredTotal += 1;

      const enableRetail =
        product.form === 'arrangement' || product.form === 'pot' || index % 3 === 1;
      if (enableRetail && !product.retailEnabled) {
        product.retailEnabled = true;
        product.retailPrice = roundThousand(product.referencePrice * 1.18);
        dirty = true;
      }

      const markSample =
        (product.form === 'arrangement' || index === 2) &&
        sampleMarked < 8 &&
        ['cuc', 'hong', 'ly', 'cat-tuong', 'cuc-hoa-mi', 'hoa-khac'].some((slug) =>
          product.slug.includes(slug),
        );
      if (markSample && !product.isSampleBox) {
        product.isSampleBox = true;
        product.retailEnabled = true;
        product.retailPrice = product.retailPrice ?? roundThousand(product.referencePrice * 1.15);
        sampleMarked += 1;
        dirty = true;
      }

      if (product.wholesaleEnabled && (!product.wholesaleTiers || !product.wholesaleTiers.length)) {
        product.wholesaleTiers = buildWholesaleTiers(product.referencePrice);
        dirty = true;
      }

      if (product.totalSold === 0) {
        product.totalSold = (visibleProducts.length - index) * 45 + (shouldFeature ? 120 : 25);
        dirty = true;
      }

      if (dirty) await productsRepo.save(product);

      if (shouldFeature || product.isSampleBox) {
        const existingVariants = await variantsRepo.findBy({ productId: product.id });
        const existingSkus = new Set(existingVariants.map((v) => v.sku));
        const specs = [
          {
            sku: 'LOAI-1-CHUAN',
            label:
              product.unit === 'canh' ? 'Loại 1 · Cành tuyển dài' : 'Loại 1 · Tuyển chọn tại vườn',
            unit: product.unit,
            bundleSize: product.bundleSize ?? (product.unit === 'canh' ? 20 : null),
            wholesalePrice: product.referencePrice,
            retailPrice: roundThousand(product.referencePrice * 1.2),
            stockQty: 180 + index * 20,
            position: 0,
          },
          {
            sku: 'LOAI-2-TIEU-CHUAN',
            label: 'Loại 2 · Tiêu chuẩn cắm tiệm',
            unit: product.unit,
            bundleSize: product.bundleSize ?? (product.unit === 'canh' ? 20 : null),
            wholesalePrice: roundThousand(product.referencePrice * 0.88),
            retailPrice: roundThousand(product.referencePrice * 1.05),
            stockQty: 260 + index * 30,
            position: 1,
          },
          ...(product.isSampleBox
            ? [
                {
                  sku: 'HOP-MAU-THU',
                  isSample: true,
                  label: 'Hộp mẫu thử chất lượng vườn',
                  unit: 'hop' as const,
                  bundleSize: 10,
                  wholesalePrice: roundThousand(product.referencePrice * 1.1),
                  retailPrice: product.retailPrice ?? roundThousand(product.referencePrice * 1.15),
                  stockQty: 40,
                  position: 2,
                },
              ]
            : []),
        ];
        for (const spec of specs) {
          if (existingSkus.has(spec.sku)) continue;
          await variantsRepo.save(
            variantsRepo.create({
              productId: product.id,
              ...spec,
              isActive: true,
            }),
          );
          variantTotal += 1;
        }
      }
    }

    const farmBatches = await batchesRepo.findBy({ artisanId: profile.id });
    for (const batch of farmBatches) {
      if (batch.status === 'draft') continue;
      let batchDirty = false;
      if (batch.expectedQty === null) {
        batch.expectedQty = batch.expectedUnit === 'canh' ? 1200 : 120;
        batchDirty = true;
      }
      if (batch.status === 'closed' && batch.harvestedQty === null) {
        batch.harvestedQty = Math.max(batch.expectedQty, batch.reservedQty);
        batchDirty = true;
      }
      if (batchDirty) await batchesRepo.save(batch);
    }
  }

  // Seed verified reviews on delivered demo allocations (never duplicate).
  const delivered = await database.getRepository(Allocation).find({
    where: { status: 'confirmed' },
    order: { deliveredOn: 'DESC', id: 'ASC' },
  });
  const reviewsRepo = database.getRepository(Review);
  let seededReviews = 0;

  if (delivered.length > 0) {
    const orders = await database.getRepository(Order).findBy({
      id: In([...new Set(delivered.map((a) => a.orderId))]),
    });
    const orderMap = new Map(orders.map((o) => [o.id, o]));
    const requests = orders.length
      ? await database.getRepository(QuotationRequest).findBy({
          id: In([...new Set(orders.map((o) => o.requestId))]),
        })
      : [];
    const reqMap = new Map(requests.map((r) => [r.id, r]));

    for (const [idx, alloc] of delivered.entries()) {
      if (await reviewsRepo.existsBy({ allocationId: alloc.id })) continue;
      const order = orderMap.get(alloc.orderId);
      const req = order ? reqMap.get(order.requestId) : undefined;
      if (!order || !req) continue;

      const template = REVIEW_SAMPLES[idx % REVIEW_SAMPLES.length]!;
      const review = await reviewsRepo.save(
        reviewsRepo.create({
          artisanId: alloc.artisanId,
          buyerId: req.buyerId,
          orderId: order.id,
          allocationId: alloc.id,
          overallRating: template.overall,
          freshnessRating: template.freshness,
          packagingRating: template.packaging,
          timelinessRating: template.timeliness,
          comment: template.comment,
          contextLabel:
            `Đơn sỉ ${(alloc.deliveredQty ?? alloc.quantity).toLocaleString('vi-VN')} ${req.unit ? unitName(req.unit) : ''} · ${req.title}`.slice(
              0,
              160,
            ),
          vendorReply: template.reply,
          vendorRepliedAt: template.reply ? new Date(now.getTime() - 86_400_000) : null,
          status: 'published',
        }),
      );
      const photoAssets = template.photos
        .map((id) => images.optional(id))
        .filter((asset): asset is NonNullable<typeof asset> => Boolean(asset));
      if (photoAssets.length > 0) {
        await images.replace('review', review.id, photoAssets);
      }
      seededReviews += 1;
    }
  }

  const metricsService = app.get(FarmMetricsService);
  await database.transaction(async (manager) => {
    for (const profile of activeProfiles) {
      await metricsService.recalculateAll(manager, profile.id);
    }
  });

  await metadata.save({ key: COMMERCIAL_MARKER, value: '1' });
  log(
    `Đã bổ sung dữ liệu thương mại Phase 1: ${featuredTotal} hoa nổi bật, ${variantTotal} biến thể, ${seededReviews} đánh giá đã xác minh.`,
  );
}
