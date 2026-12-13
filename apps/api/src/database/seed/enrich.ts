import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { Account } from '../../modules/auth/account.entity.js';
import { AuthService } from '../../modules/auth/auth.service.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { ArtisansService } from '../../modules/artisans/artisans.service.js';
import { slugify } from '../../modules/artisans/profile-rules.js';
import { FlowerCategory, Product } from '../../modules/catalog/catalog.entities.js';
import type { ProductForm } from '../../modules/catalog/catalog.entities.js';
import { AllocationBatch } from '../../modules/orders/order.entities.js';
import { ImageStore } from '../../modules/media/image-store.js';
import { MediaFile } from '../../modules/media/media.entity.js';
import { MediaService } from '../../modules/media/media.service.js';
import { Batch, Milestone } from '../../modules/traceability/traceability.entities.js';
import type { BatchStatus } from '../../modules/traceability/traceability.entities.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { CATEGORY_NAMES } from './base.js';
import { ARTISANS, NEWS_SEED } from './content.js';
import { seedNews } from './news-seed.js';
import { growerFor, referencePrice, visitWeek, WORKFLOW_ADDRESSES } from './village.js';
import {
  CARE_NOTES,
  EXTRA_ARTISANS,
  SEASONS,
  STAGE_NOTES,
  GARDEN_QUOTES,
} from './enrichment-content.js';
import { ASSET_COLORS, colorMatchesAsset, DemoImages, extractColor } from './generated-assets.js';
import { uniqueDemoProductSpec } from './product-spec.js';
import {
  extraAssetForDemoProduct,
  seedCommercialPhase1,
  STOREFRONT_HEROES,
} from './commercial-phase1.js';
import { TOUR_EXPERIENCE_PHOTOS } from './commercial-phase4.js';
import { TOUR_EXPERIENCE_PHOTO } from '../../modules/tourism/tourism.service.js';
import { originalNewsTitles, profileStory, scheduleFor, seedSale } from './public-content.js';
import { enrichTransactions } from './enrichment-transactions.js';

const MARKER = 'demo-sunburst-v1';
const CONTENT_MARKER = 'demo-redesign-content-v8';
const STAGE_OFFSETS = [0, 3, 18, 40, 65, 73, 78] as const;
const CATEGORY_KEYS = [
  'cuc',
  'hong',
  'ly',
  'dong-tien',
  'thuoc-duoc',
  'cat-tuong',
  'lay-on',
  'hoa-mi',
  'violet',
  'loa-ken',
  'hoa-khac',
];
const CUC_SUPPORTING: Record<number, string[]> = {
  1: ['stage-planting'],
  2: ['stage-weeding', 'stage-feeding'],
  3: ['stage-netting', 'stage-pinching'],
  4: ['stage-buds'],
  6: ['stage-sorting', 'stage-packing'],
};

function hashInt(input: string): number {
  return createHash('sha256').update(input).digest().readUInt32BE(0);
}

function groupById<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

/** D-1 (TK-09): trải ngày thu hoạch quanh hôm nay theo băm ổn định của mã lô. */
function batchHarvestOffsetDays(code: string, status: BatchStatus): number {
  const spread = hashInt(`${code}:d`);
  if (status === 'closed') return -(1 + (spread % 30));
  const bucket = hashInt(code) % 100;
  if (bucket < 35) return 15 + (spread % 46);
  if (bucket < 50) return spread % 15;
  if (bucket < 80) return -(1 + (spread % 30));
  return -(31 + (spread % 90));
}

function seasonalHarvest(
  today: string,
  code: string,
  status: BatchStatus,
  months: number[],
  occupiedMonths: ReadonlySet<string> = new Set(),
): string {
  const offset = batchHarvestOffsetDays(code, status);
  const date = addDays(today, offset);
  if (months.length === 0) return date;
  const latestOffset = status === 'closed' ? -1 : 73;
  // Chọn ngày gần lịch rải nhất mà lô đã có thể bắt đầu, tránh trùng tên lứa
  // của cùng sản phẩm khi hai lứa rơi vào cùng tháng.
  for (let distance = 0; distance <= 730; distance++) {
    for (const candidate of [offset - distance, offset + distance]) {
      if (candidate > latestOffset) continue;
      const day = addDays(today, candidate);
      if (months.includes(Number(day.slice(5, 7))) && !occupiedMonths.has(day.slice(0, 7))) {
        return day;
      }
    }
  }
  throw new Error(`Không tìm thấy ngày thu hợp mùa cho ${code}`);
}

/** D-3: lấy mùa theo loại hoa, chỉ bớt tối đa một tháng ở biên để không phình bảng 12 tháng. */
function productSeasonMonths(cat: number, slug: string): number[] {
  const base = [...SEASONS[cat]!];
  if (base.length < 3) return base;
  const set = new Set(base);
  const start = base.find((m) => !set.has(((m + 10) % 12) + 1));
  const end = base.find((m) => !set.has((m % 12) + 1));
  const variant = hashInt(`season:${slug}`) % 4;
  if (variant === 1 && start !== undefined) return base.filter((m) => m !== start);
  if (variant === 2 && end !== undefined) return base.filter((m) => m !== end);
  return base;
}

function batchNameFromProduct(productName: string, harvestOrStart: string): string {
  const [year, monthStr] = harvestOrStart.slice(0, 7).split('-');
  const suffix = ` lứa tháng ${Number(monthStr)}/${year}`;
  return `${productName.slice(0, 120 - suffix.length)}${suffix}`;
}

/** TK-33: bỏ ngày bắt đầu và ngày thu khỏi mẫu đoạn câu chuyện (đã có trong bảng thông tin). */
function batchStory(
  cat: number,
  form: ProductForm,
  flowerTitle: string,
  artisanName: string,
): string {
  const body =
    form === 'seedling'
      ? `Lứa cây giống ${flowerTitle} được ươm tại ${artisanName}. Cây con được theo dõi bộ rễ và lá non trong khay hoặc bầu đất trước khi tách bầu giao vườn.`
      : form === 'pot'
        ? `Lứa ${flowerTitle} trồng chậu được chăm tại ${artisanName}. Cây được theo dõi độ chắc của giá thể và dáng tán nguyên chậu trước khi xuất vườn.`
        : form === 'arrangement'
          ? `Lứa ${flowerTitle} bó tại vườn được chăm tại ${artisanName}. ${CARE_NOTES[cat]}`
          : `Lứa ${flowerTitle} được chăm tại ${artisanName}. ${CARE_NOTES[cat]}`;
  return `${GARDEN_QUOTES[cat]}\n\n${body}`;
}

async function deleteSeedMilestones(
  database: DataSource,
  media: MediaService,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  const removedIds = await database.transaction(async (manager) => {
    const allIds: string[] = [];
    for (const id of ids) {
      allIds.push(...(await media.removeAll(manager, 'milestone', id)));
    }
    await manager.getRepository(Milestone).delete({ id: In(ids) });
    await manager
      .getRepository(ApplicationMetadata)
      .delete({ key: In(ids.map((id) => `ai:milestone:${id}`)) });
    return allIds;
  });
  await media.purgeFiles(removedIds);
}

/** Chỉ bổ sung dữ liệu demo và ảnh seed; không reset, không đổi API/luồng nghiệp vụ. */
export async function enrichDemo(
  app: INestApplication,
  log: (message: string) => void = () => undefined,
  password = 'Demo12345',
) {
  const database = app.get(DataSource);
  const metadata = database.getRepository(ApplicationMetadata);
  if (!(await metadata.existsBy({ key: 'demo' }))) {
    throw new Error(
      'Chưa có demo nền. Chạy --demo trước; --enrich-demo không áp dụng lên dữ liệu thật.',
    );
  }
  // Xác minh toàn bộ manifest/hash trước khi bắt đầu ghi vào CSDL.
  const images = new DemoImages(app);
  const now = app.get(Clock).now();
  const today = vnDate(now);
  const mediaService = app.get(MediaService);
  const mediaFiles = database.getRepository(MediaFile);
  const categoryRows = await database.getRepository(FlowerCategory).find();
  const categories = CATEGORY_NAMES.map((name) => {
    const found = categoryRows.find((c) => c.name === name);
    if (!found) throw new Error(`Thiếu phân loại gốc: ${name}`);
    return found;
  });
  // Không lấy findIndex của kết quả SQL không có ORDER BY làm chỉ số phân loại ảnh.
  const categoryIndex = new Map(categories.map((category, index) => [category.id, index]));
  const accounts = database.getRepository(Account);
  const profiles = database.getRepository(ArtisanProfile);
  const products = database.getRepository(Product);
  const batches = database.getRepository(Batch);
  const milestones = database.getRepository(Milestone);
  const updateContent = !(await metadata.existsBy({ key: CONTENT_MARKER }));
  const firstRun = !(await metadata.existsBy({ key: MARKER }));
  for (const [index, seed] of EXTRA_ARTISANS.entries()) {
    const email = `${seed.key}@demo.vbloom.example`;
    let account = await accounts.findOneBy({ email });
    if (!account) {
      account = await database.transaction((manager) =>
        app.get(AuthService).createAccount(manager, {
          email,
          password,
          fullName: seed.owner,
          phone: `09000004${String(index + 1).padStart(2, '0')}`,
          role: 'member',
          status: 'active',
        }),
      );
    }
    let profile = await profiles.findOneBy({ accountId: account.id });
    if (!profile) {
      profile = await profiles.save(
        profiles.create({
          accountId: account.id,
          status: 'active',
          slug: slugify(seed.name),
          bankCode: 'VCB',
          bankAccountNumber: '0000000000',
          bankAccountHolder: 'TAI KHOAN MINH HOA',
          ownerName: seed.owner,
          name: seed.name,
          address: 'Phường Tây Tựu, Hà Nội (vị trí minh họa)',
          mainCategoryId: categories[seed.main]!.id,
          note: 'Nhà vườn hư cấu; ảnh minh họa AI Sunburst, không dùng làm bằng chứng xác minh.',
          story: seed.story,
          foundedYear: seed.year,
          generations: (index % 2) + 1,
          showPhone: index % 2 === 0,
          lat: seed.lat,
          lng: seed.lng,
          visitEnabled: seed.visit !== 'none',
          visitSchedule:
            seed.visit === 'none'
              ? null
              : Array.from({ length: 7 }, (_, day) =>
                  (seed.visit === 'scheduled' && day !== 0 && day !== 6) ||
                  (seed.visit !== 'scheduled' && day === 0 && seed.main % 2 === 0)
                    ? null
                    : {
                        open: '07:00',
                        close: '17:30',
                      },
                ),
          visitActivities: seed.visit === 'none' ? [] : ['tham-quan-vuon', 'chup-anh'],
          visitFee: 'Miễn phí theo lịch hẹn (minh họa)',
          visitNotes: 'Hồ sơ demo. Xin phép trước khi vào luống hoặc chụp ảnh; không tự hái hoa.',
          visitPaused: seed.visit === 'paused',
          visitPausedReason:
            seed.visit === 'paused' ? 'Đang sắp xếp khu thu hoạch (minh họa)' : null,
          visitReopenOn: seed.visit === 'paused' ? addDays(today, 7) : null,
          reviewedAt: now,
        }),
      );
    }
    if (!firstRun || (await metadata.existsBy({ key: `seed:catalog:${profile.id}` }))) continue;
    const flowers = images.forCategory(seed.main, 'flower');
    const forms: ProductForm[] = ['cut', 'cut', 'arrangement', 'pot', 'cut', 'seedling'];
    for (let n = 0; n < 11; n++) {
      const form = forms[n % forms.length]!;
      const flower = flowers[form === 'cut' ? n % flowers.length : 0]!;
      const formName = {
        cut: 'cắt cành',
        arrangement: 'bó tại vườn',
        pot: 'chậu',
        seedling: 'cây giống',
      }[form];
      const name = `${flower.title} ${formName}`;
      const slug = `demo-${seed.key}-${String(n + 1).padStart(2, '0')}`;
      const existing = await products.findOneBy({ slug, artisanId: profile.id });
      const product =
        existing ??
        (await products.save(
          products.create({
            artisanId: profile.id,
            slug,
            name,
            categoryId: categories[seed.main]!.id,
            form,
            description: `${name} tại ${seed.name}. ${CARE_NOTES[seed.main]}\n\n${
              form === 'seedling'
                ? 'Cây con trong khay hoặc bầu đất, chưa có hoa; cần tiếp tục chăm sóc sau khi nhận.'
                : form === 'pot'
                  ? 'Giao nguyên chậu, có giá thể và bộ rễ; quy cách chậu được xác nhận trong chào giá.'
                  : form === 'arrangement'
                    ? 'Hoa được bó tại vườn, giấy gói mộc; màu và số cành thống nhất khi chào giá.'
                    : 'Cắt vào sáng sớm, phân loại theo chiều dài và độ nở; giữ gốc ẩm khi vận chuyển.'
            }\n\nSản phẩm và hình ảnh minh họa cho demo; giá không phải cam kết bán hoặc chứng nhận chất lượng.`,
            unit: form === 'cut' ? 'canh' : form === 'arrangement' ? 'bo' : 'chau',
            bundleSize: form === 'arrangement' ? 20 : null,
            specNote:
              form === 'cut'
                ? 'Cành 55–75 cm; độ nở theo thỏa thuận'
                : form === 'seedling'
                  ? 'Cây con khỏe; một bầu/cây'
                  : form === 'pot'
                    ? 'Chậu 18–24 cm; nguyên cây'
                    : 'Bó 20 cành; giấy gói mộc',
            referencePrice:
              form === 'cut'
                ? 3500 + seed.main * 500 + n * 100
                : form === 'seedling'
                  ? 8000 + n * 300
                  : form === 'pot'
                    ? 85000 + n * 2000
                    : 95000 + n * 3000,
            priceUpdatedAt: now,
            minWholesaleQty: form === 'cut' ? 200 : form === 'seedling' ? 50 : 10,
            seasonMonths: productSeasonMonths(seed.main, slug),
            status: 'visible',
            createdAt: new Date(now.getTime() - n * 3_600_000 - index * 60_000),
            featured: n === 0,
          }),
        ));
      await metadata.save({ key: `seed:product:${product.id}`, value: '1' });
    }
    await metadata.save({ key: `seed:catalog:${profile.id}`, value: '1' });
  }

  const emails = [
    ...ARTISANS.map((a) => a.email),
    ...EXTRA_ARTISANS.map((a) => `${a.key}@demo.vbloom.example`),
    'vuonhongxua@demo.vbloom.example',
  ];
  const demoAccounts = await accounts.findBy({ email: In(emails) });
  const demoProfiles = await profiles.findBy({ accountId: In(demoAccounts.map((a) => a.id)) });
  // Vườn thứ hai cùng loài dùng ảnh đôi tay riêng để danh bạ và bản đồ không lặp ảnh đại diện.
  const farmsPerCategory = new Map<number, number>();
  for (const profile of [...demoProfiles].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const cat = categoryIndex.get(profile.mainCategoryId)!;
    const nth = farmsPerCategory.get(cat) ?? 0;
    farmsPerCategory.set(cat, nth + 1);
    const hands = `${CATEGORY_KEYS[cat]}-hands`;
    await images.replace('artisan-avatar', profile.id, [
      (nth ? images.optional(`${hands}-2`) : undefined) ??
        images.optional(hands) ??
        images.forCategory(cat, 'flower')[0]!,
    ]);
    if (updateContent) {
      const base = ARTISANS.find(
        (a) => a.email === demoAccounts.find((a) => a.id === profile.accountId)?.email,
      );
      const extra = EXTRA_ARTISANS.find(
        (a) =>
          `${a.key}@demo.vbloom.example` ===
          demoAccounts.find((a) => a.id === profile.accountId)?.email,
      );
      const seed = base ?? extra;
      if (seed) {
        profile.address = base?.address ?? 'Phường Tây Tựu, Hà Nội';
        profile.story = `${GARDEN_QUOTES[cat]}

${profileStory(seed.story)}`;
        profile.visitSchedule = scheduleFor(seed.visit, cat);
        profile.visitEnabled = seed.visit !== 'none';
        profile.visitPaused = seed.visit === 'paused';
        profile.visitPausedReason = profile.visitPaused
          ? 'Tạm nghỉ đón khách, đang làm đất vụ mới'
          : null;
        profile.visitReopenOn = profile.visitPaused ? addDays(today, 7) : null;
        profile.visitFee = profile.visitEnabled ? (base?.fee ?? 'Miễn phí theo lịch hẹn') : null;
        profile.visitNotes = profile.visitEnabled
          ? 'Xin phép trước khi vào luống hoặc chụp ảnh.'
          : null;
      }
      // TK-25: địa chỉ, ghim, giờ đón khách và câu chuyện theo bảng làng hoa.
      const village = growerFor(profile.slug);
      if (village) {
        const paused = village.visit === 'paused';
        profile.address = village.address;
        profile.lat = village.lat;
        profile.lng = village.lng;
        profile.story = `${GARDEN_QUOTES[cat]}\n\n${village.story}`;
        profile.visitEnabled = village.visit !== 'none';
        profile.visitPaused = paused;
        profile.visitSchedule = village.week ? visitWeek(village.week) : null;
        profile.visitActivities = village.activities;
        profile.visitFee = village.fee;
        profile.visitNotes = village.notes;
        profile.visitPausedReason = paused ? 'Tạm nghỉ đón khách, đang làm đất vụ mới' : null;
        profile.visitReopenOn = paused ? addDays(today, 7) : null;
      }
      profile.note = null;
      await profiles.save(profile);
    }
    // Ảnh vườn: ít nhất bốn ảnh từ chính hoa của vườn, ảnh đầu khác nhau giữa các vườn cùng loại.
    const sameCategory = demoProfiles
      .filter((other) => other.mainCategoryId === profile.mainCategoryId)
      .sort((a, b) => a.slug.localeCompare(b.slug));
    const pool = [...images.forCategory(cat, 'garden'), ...images.forCategory(cat, 'flower')];
    const shift = (sameCategory.findIndex((other) => other.id === profile.id) * 3) % pool.length;
    const heroId = STOREFRONT_HEROES[profile.slug];
    const heroAsset = heroId ? images.optional(heroId) : undefined;
    const farmGalleryAssets = ['wide', 'shed', 'detail']
      .map((part) => images.optional(`farm-${profile.slug}-${part}`))
      .filter((asset): asset is NonNullable<typeof asset> => Boolean(asset));
    const keeperAsset = images.optional(`${CATEGORY_KEYS[cat]}-keeper`);
    const baseGarden = Array.from(
      { length: Math.min(heroAsset ? 4 : 5, pool.length) },
      (_, i) => pool[(shift + i) % pool.length]!,
    );
    const gardenGallery =
      farmGalleryAssets.length > 0
        ? [
            ...farmGalleryAssets,
            ...(keeperAsset ? [keeperAsset] : []),
            ...(heroAsset ? [heroAsset] : []),
            ...baseGarden,
          ].slice(0, 5)
        : heroAsset
          ? [heroAsset, ...baseGarden]
          : baseGarden;
    await images.replace('artisan-garden', profile.id, gardenGallery);
    // Giữ nguyên minh chứng và chứng nhận của hồ sơ cũ; AI không dùng làm bằng chứng.
    if (profile.note?.includes('AI Sunburst')) {
      await images.replace(
        'artisan-evidence',
        profile.id,
        [images.forCategory(cat, 'garden')[0]!],
        'private',
      );
    }
    await app.get(ArtisansService).refreshReadiness(profile.id);
  }

  if (updateContent) {
    // TK-25: tên cơ quan có thật không được dùng làm đơn vị cấp chứng nhận trong dữ liệu bịa.
    await database.query(
      `UPDATE certificates SET issuer = 'Nhóm đánh giá canh tác sạch Tây Tựu' WHERE issuer LIKE 'Chi cục%'`,
    );
    await database.query(
      `UPDATE certificates SET issuer = 'Tổ hợp tác trồng hoa Xóm Giữa' WHERE issuer LIKE 'HTX%'`,
    );
    // Mỗi vườn có số sản phẩm riêng (8–12): bổ sung nếu đang ít hơn chỉ tiêu.
    const forms: ProductForm[] = ['cut', 'arrangement', 'cut', 'pot', 'cut'];
    for (const profile of demoProfiles) {
      const target = growerFor(profile.slug)?.products;
      if (!target) continue;
      const owned = await products.findBy({ artisanId: profile.id, status: 'visible' });
      const marked = new Set(
        (await metadata.findBy({ key: In(owned.map(({ id }) => `seed:product:${id}`)) })).map(
          ({ key }) => key.split(':').at(-1),
        ),
      );
      const stock = owned.filter(({ id }) => marked.has(id));
      for (let n = stock.length; n < target; n++) {
        const form = forms[n % forms.length]!;
        const slug = `${profile.slug}-bo-sung-${n + 1}`;
        const product =
          (await products.findOneBy({ slug })) ??
          (await products.save(
            products.create({
              artisanId: profile.id,
              slug,
              name: `${profile.name} bổ sung ${n + 1}`,
              categoryId: profile.mainCategoryId,
              form,
              description: CARE_NOTES[categoryIndex.get(profile.mainCategoryId)!]!,
              unit: form === 'cut' ? 'canh' : form === 'arrangement' ? 'bo' : 'chau',
              bundleSize: form === 'arrangement' ? 10 : null,
              specNote: null,
              referencePrice: 10000,
              priceUpdatedAt: now,
              minWholesaleQty: form === 'cut' ? 200 : 10,
              seasonMonths: productSeasonMonths(categoryIndex.get(profile.mainCategoryId)!, slug),
              status: 'visible',
              createdAt: new Date(now.getTime() - n * 3_600_000),
              featured: false,
            }),
          ));
        await metadata.save({ key: `seed:product:${product.id}`, value: '1' });
      }
    }
  }
  const candidates = await products.find({
    where: { artisanId: In(demoProfiles.map((p) => p.id)) },
  });
  const markers = await metadata.findBy({
    key: In(candidates.flatMap(({ id }) => [`seed:product:${id}`, `ai:product:${id}`])),
  });
  const seededIds = new Set(markers.map(({ key }) => key.split(':').at(-1)));
  const seeded = candidates.filter(({ id }) => seededIds.has(id));
  const candidateBatches = await batches.findBy({ productId: In(seeded.map(({ id }) => id)) });
  const journal = await milestones.findBy({ batchId: In(candidateBatches.map(({ id }) => id)) });
  const journals = groupById(journal, (item) => item.batchId);
  const batchMarkers = await metadata.findBy({
    key: In(candidateBatches.map(({ id }) => `seed:batch:${id}`)),
  });
  const markedBatches = new Set(batchMarkers.map(({ key }) => key.split(':').at(-1)));
  const seededBatches = candidateBatches.filter(
    (batch) =>
      markedBatches.has(batch.id) ||
      GARDEN_QUOTES.some((quote) => batch.story?.startsWith(quote)) ||
      batch.story?.startsWith('Lứa hoa được trồng từ ngày ') ||
      batch.story?.startsWith('Lứa hoa "') ||
      (batch.name === 'Lứa cúc xuân (đang soạn)' && journal.some((m) => m.batchId === batch.id)),
  );
  const batchesByProduct = groupById(candidateBatches, (batch) => batch.productId);
  const seededBatchIds = new Set(seededBatches.map(({ id }) => id));
  const linked = await database
    .getRepository(AllocationBatch)
    .findBy({ batchId: In(candidateBatches.map(({ id }) => id)) });
  const linkedIds = new Set(linked.map(({ batchId }) => batchId));
  const userMedia = await mediaFiles.findBy({
    ownerId: In([...seeded.map(({ id }) => id), ...journal.map(({ id }) => id)]),
  });
  const protectedMedia = new Set(
    userMedia.filter((file) => file.uploaderId !== null).map((file) => file.ownerId),
  );
  const hasHumanJournal = (batch: Batch) =>
    journals.get(batch.id)?.some((m) => m.authorId !== null || protectedMedia.has(m.id)) ?? false;
  const signature = (batch: Batch) => /-000[1-9]$/.test(batch.code);
  const retained: Product[] = [];
  for (const profile of demoProfiles) {
    const stock = seeded.filter((product) => product.artisanId === profile.id);
    const keep = new Set(
      stock.filter(
        (product) =>
          protectedMedia.has(product.id) ||
          batchesByProduct
            .get(product.id)
            ?.some(
              (b) =>
                signature(b) ||
                !seededBatchIds.has(b.id) ||
                hasHumanJournal(b) ||
                linkedIds.has(b.id),
            ),
      ),
    );
    if (updateContent) {
      const target = growerFor(profile.slug)?.products ?? 11;
      const mainWanted = Math.ceil(target * 0.8);
      const ranked = [...stock].sort(
        (a, b) =>
          Number(b.status === 'visible') - Number(a.status === 'visible') ||
          Number(b.featured) - Number(a.featured) ||
          Number(b.form === 'seedling') - Number(a.form === 'seedling') ||
          a.slug.localeCompare(b.slug, 'vi'),
      );
      for (const product of ranked.filter((p) => p.categoryId === profile.mainCategoryId)) {
        if ([...keep].filter((p) => p.categoryId === profile.mainCategoryId).length >= mainWanted)
          break;
        keep.add(product);
      }
      for (const product of ranked.filter((p) => p.categoryId !== profile.mainCategoryId)) {
        if (keep.size >= target) break;
        if (product.status === 'visible') keep.add(product);
      }
      for (const product of ranked) {
        if (keep.size >= target) break;
        if (product.status === 'visible') keep.add(product);
      }
      for (const product of stock) {
        if (keep.has(product)) continue;
        const doomedBatches = batchesByProduct.get(product.id) ?? [];
        const doomedMilestones = doomedBatches.flatMap(({ id }) => journals.get(id) ?? []);
        const owners = [product.id, ...doomedMilestones.map(({ id }) => id)];
        const files = userMedia.filter((file) => owners.includes(file.ownerId));
        await database.transaction(async (manager) => {
          if (files.length) await manager.delete(MediaFile, { id: In(files.map(({ id }) => id)) });
          await manager.delete(Milestone, { id: In(doomedMilestones.map(({ id }) => id)) });
          await manager.delete(Batch, { id: In(doomedBatches.map(({ id }) => id)) });
          await manager.delete(Product, product.id);
          await manager.delete(ApplicationMetadata, {
            key: In([
              `seed:product:${product.id}`,
              `ai:product:${product.id}`,
              ...doomedBatches.map(({ id }) => `seed:batch:${id}`),
              ...doomedMilestones.map(({ id }) => `ai:milestone:${id}`),
            ]),
          });
        });
        await Promise.all(files.map(({ id }) => app.get(ImageStore).remove(id)));
      }
    } else {
      stock.forEach((product) => keep.add(product));
    }
    const usedNames = new Set(
      candidates
        .filter((p) => p.artisanId === profile.id && !seededIds.has(p.id))
        .map((p) => p.name),
    );
    const keepSorted = [...keep].sort((a, b) => a.slug.localeCompare(b.slug));
    const stableIndex = new Map(
      [...keep].sort((a, b) => a.id.localeCompare(b.id)).map((p, i) => [p.id, i]),
    );
    const slotAssignments = new Map<
      string,
      {
        cat: number;
        form: ProductForm;
        flowerTitle: string;
        priceSpreadKey: string;
      }
    >();
    if (updateContent) {
      const target = growerFor(profile.slug)?.products ?? 11;
      const mainCat = categoryIndex.get(profile.mainCategoryId)!;
      const mainWanted = Math.ceil(target * 0.8);
      const mainSlots = images.productSlots(mainCat).map((s) => ({ cat: mainCat, ...s }));
      const neighborCats = [1, 2, 3]
        .map((step) => (mainCat + step) % 10)
        .filter((c) => c !== mainCat);
      const neighborSlots = neighborCats.flatMap((c) =>
        images
          .productSlots(c)
          .filter((s) => s.form === 'cut')
          .map((s) => ({ cat: c, ...s })),
      );
      const usedCovers = new Set<string>();
      const claimSlot = (
        product: Product,
        candidatesPool: {
          cat: number;
          form: ProductForm;
          flower: { title: string };
          cover: { id: string };
        }[],
      ) => {
        const lower = product.name.toLocaleLowerCase('vi');
        const free = candidatesPool.filter((s) => !usedCovers.has(s.cover.id));
        const picked =
          free.find(
            (s) =>
              s.form === product.form && lower.includes(s.flower.title.toLocaleLowerCase('vi')),
          ) ??
          free.find((s) => lower.includes(s.flower.title.toLocaleLowerCase('vi'))) ??
          free.find((s) => s.form === product.form) ??
          free[0];
        if (!picked) throw new Error(`Không đủ ảnh bìa riêng cho vườn ${profile.slug}`);
        usedCovers.add(picked.cover.id);
        slotAssignments.set(product.id, {
          cat: picked.cat,
          form: picked.form,
          flowerTitle: picked.flower.title,
          priceSpreadKey: picked.flower.title,
        });
        return picked;
      };

      const isProtected = (product: Product) =>
        product.slug === 'cuc-pha-le-vang-cat-canh-vuon-cuc-ong-lam' ||
        protectedMedia.has(product.id) ||
        (batchesByProduct
          .get(product.id)
          ?.some(
            (b) =>
              signature(b) ||
              !seededBatchIds.has(b.id) ||
              hasHumanJournal(b) ||
              linkedIds.has(b.id),
          ) ??
          false);

      let assignedMain = 0;
      for (const product of keepSorted.filter(isProtected)) {
        const pCat = categoryIndex.get(product.categoryId)!;
        const pool =
          pCat === mainCat
            ? mainSlots
            : [...mainSlots, ...neighborSlots].filter((s) => s.cat === pCat);
        const slot = claimSlot(product, pool.length ? pool : neighborSlots);
        if (slot.cat === mainCat) assignedMain++;
      }

      const unProtected = keepSorted.filter((p) => !isProtected(p));
      const mainFirst = [
        ...unProtected.filter((p) => p.categoryId === profile.mainCategoryId),
        ...unProtected.filter((p) => p.categoryId !== profile.mainCategoryId),
      ];
      const neighborQueue: Product[] = [];
      for (const product of mainFirst) {
        if (assignedMain < mainWanted && mainSlots.some((s) => !usedCovers.has(s.cover.id))) {
          claimSlot(product, mainSlots);
          assignedMain++;
        } else {
          neighborQueue.push(product);
        }
      }
      for (const product of neighborQueue) {
        const existingCat = categoryIndex.get(product.categoryId)!;
        const preferred = neighborSlots.filter(
          (s) => s.cat === existingCat && !usedCovers.has(s.cover.id),
        );
        claimSlot(product, preferred.length ? preferred : neighborSlots);
      }
    }

    for (const [index, product] of keepSorted.entries()) {
      const assigned = slotAssignments.get(product.id);
      const cat = assigned ? assigned.cat : categoryIndex.get(product.categoryId)!;
      const flower = assigned
        ? { title: assigned.flowerTitle }
        : images.forProduct(cat, 'cut', product.name, index)[0]!;
      if (updateContent) {
        const oldSlug = product.slug;
        const prevCat = categoryIndex.get(product.categoryId)!;
        if (assigned) {
          product.categoryId = categories[assigned.cat]!.id;
          product.form = assigned.form;
        }
        const { label, ...sale } = seedSale(product, hashInt(product.id));
        const base = `${flower.title} ${label}`;
        const hero = oldSlug === 'cuc-pha-le-vang-cat-canh-vuon-cuc-ong-lam';
        const spec = hero
          ? { name: 'Cúc pha lê vàng cắt cành', specNote: 'Cành dài 60–70 cm', bundleSize: null }
          : uniqueDemoProductSpec(base, sale, usedNames, hashInt(oldSlug));
        Object.assign(product, sale, spec);
        // TK-25: giá theo loài hoa (không theo dạng bán); mỗi giống một vị trí riêng trong khoảng giá.
        const spread =
          0.7 * ((hashInt(`price:${flower.title}`) % 1000) / 1000) +
          0.3 * ((hashInt(`price:${product.id}`) % 1000) / 1000);
        product.referencePrice = referencePrice({
          category: cat,
          form: product.form,
          bundleSize: product.bundleSize,
          spread,
        });
        product.description =
          product.form === 'seedling'
            ? 'Cây con trong bầu hoặc khay. Giữ ẩm giá thể sau khi nhận cây.'
            : CARE_NOTES[cat]!;
        const validMonths = new Set(SEASONS[cat]!);
        const keepSeasons =
          prevCat === cat &&
          product.seasonMonths?.length &&
          product.seasonMonths.every((m) => validMonths.has(m));
        product.seasonMonths = keepSeasons
          ? product.seasonMonths
          : productSeasonMonths(cat, oldSlug);
        let slug = hero ? oldSlug : slugify(`${product.name}-${profile.slug}`).slice(0, 132);
        const prefix = slug;
        for (let n = 2; slug !== oldSlug && (await products.existsBy({ slug })); n++)
          slug = `${prefix}-${n}`;
        product.slug = slug;
        product.priceUpdatedAt = now;
        await products.save(product);
      }
      const stable = stableIndex.get(product.id) ?? index;
      const baseAssets = images.forProduct(cat, product.form, product.name, stable);
      const extraAsset = extraAssetForDemoProduct(cat, stable, images);
      await images.replace(
        'product',
        product.id,
        extraAsset ? [...baseAssets, extraAsset] : baseAssets,
      );
      retained.push(product);
    }
  }

  const productMap = new Map(retained.map((product) => [product.id, product]));
  const demoBatches = seededBatches.filter((batch) => productMap.has(batch.productId));
  for (const product of retained) {
    if (product.status === 'draft' || batchesByProduct.has(product.id)) continue;
    const batch = batches.create({
      productId: product.id,
      artisanId: product.artisanId,
      status: 'published',
      publishedAt: now,
    });
    demoBatches.push(batch);
  }
  const occupiedCodes = new Set(
    (await batches.find({ select: { code: true } })).map((b) => b.code),
  );
  const occupiedMonths = new Map<string, Set<string>>();
  for (const batch of demoBatches.sort((a, b) => (a.code ?? '').localeCompare(b.code ?? ''))) {
    const product = productMap.get(batch.productId)!;
    const cat = categoryIndex.get(product.categoryId)!;
    const flower = images.forProduct(cat, 'cut', product.name)[0]!;
    if (hasHumanJournal(batch)) continue;
    const existing = journals.get(batch.id) ?? [];
    if (updateContent || !batch.id) {
      const occupied = occupiedMonths.get(product.id) ?? new Set<string>();
      occupiedMonths.set(product.id, occupied);
      batch.expectedHarvestOn = seasonalHarvest(
        today,
        batch.code ?? product.slug,
        batch.status,
        product.seasonMonths ?? [],
        occupied,
      );
      occupied.add(batch.expectedHarvestOn.slice(0, 7));
      batch.startDate = addDays(batch.expectedHarvestOn, -73);
      batch.name = batchNameFromProduct(product.name, batch.expectedHarvestOn);
      batch.variety = flower.title;
      if (!batch.area || /minh họa/i.test(batch.area)) batch.area = 'Luống ngoài đồng';
      batch.expectedUnit = product.unit;
      batch.expectedQty ??= product.unit === 'canh' ? 1500 : 100;
      const artisanName = demoProfiles.find((p) => p.id === batch.artisanId)!.name;
      batch.story = batchStory(cat, product.form, flower.title, artisanName);
      batch.contentUpdatedAt = now;
      const stamp = batch.startDate.slice(2, 7).replace('-', '');
      const suffix =
        batch.code && signature(batch)
          ? Number(batch.code.slice(-4))
          : 10 + (hashInt(batch.code ?? product.slug) % 9990);
      occupiedCodes.delete(batch.code);
      for (let i = 0; i < 10000; i++) {
        const code = `TT-${stamp}-${String((suffix + i) % 10000).padStart(4, '0')}`;
        if (occupiedCodes.has(code)) continue;
        batch.code = code;
        occupiedCodes.add(code);
        break;
      }
      await database.transaction(async (manager) => {
        await manager.save(Batch, batch);
        await manager.save(ApplicationMetadata, { key: `seed:batch:${batch.id}`, value: '1' });
      });
    }

    const hasSpeciesStages = cat !== 10 || flower.title === 'Hướng dương';
    const phase =
      cat === 0
        ? ['Thắp đèn và kiểm tra nụ', 'stage-lights']
        : cat === 2
          ? ['Theo dõi nụ và đỡ cành', 'stage-lily-buds']
          : [
              'Kiểm tra lá và cành',
              (hasSpeciesStages
                ? images.optional(`${CATEGORY_KEYS[cat]}-stage-buds`)?.id
                : 'stage-inspection') ?? 'stage-inspection',
            ];
    const seedling = !hasSpeciesStages ? null : images.forCategory(cat, 'seedling')[0]!.id;
    const nursery = product.form === 'seedling';
    const potted = product.form === 'pot';
    const plantingImageId =
      !nursery && cat !== 0 && hasSpeciesStages
        ? (images.optional(`${CATEGORY_KEYS[cat]}-stage-planting`)?.id ?? seedling)
        : seedling;
    const careImageId = nursery
      ? null
      : cat !== 0 && hasSpeciesStages
        ? (images.optional(`${CATEGORY_KEYS[cat]}-stage-care`)?.id ?? 'stage-watering')
        : 'stage-watering';
    const harvestImageId =
      cat === 0
        ? 'stage-harvest-cuc'
        : cat === 1
          ? 'stage-harvest-hong'
          : cat === 2
            ? 'stage-harvest-ly'
            : hasSpeciesStages
              ? (images.optional(`${CATEGORY_KEYS[cat]}-stage-harvest`)?.id ?? null)
              : null;
    const stages = [
      ['Làm đất, lên luống', 'stage-soil', STAGE_OFFSETS[0]],
      ['Xuống giống', plantingImageId, STAGE_OFFSETS[1]],
      ['Tưới, làm cỏ và chăm sóc', careImageId, STAGE_OFFSETS[2]],
      [nursery ? 'Theo dõi rễ và lá non' : phase[0]!, nursery ? null : phase[1]!, STAGE_OFFSETS[3]],
      [
        nursery ? 'Chọn cây con khỏe' : 'Theo dõi độ nở',
        nursery ? null : flower.id,
        STAGE_OFFSETS[4],
      ],
      [
        nursery ? 'Tách bầu cây giống' : potted ? 'Kiểm tra nguyên chậu' : 'Thu hoạch (cắt cành)',
        nursery
          ? null
          : potted
            ? hasSpeciesStages
              ? images.forCategory(cat, 'pot')[0]!.id
              : null
            : harvestImageId,
        STAGE_OFFSETS[5],
      ],
      [
        nursery
          ? 'Xếp khay cây giống'
          : potted
            ? 'Chuẩn bị chậu xuất vườn'
            : 'Phân loại, bó, đóng gói',
        nursery || potted
          ? null
          : hasSpeciesStages
            ? images.forCategory(cat, 'arrangement')[0]!.id
            : null,
        STAGE_OFFSETS[6],
      ],
    ] as const;

    const toDeleteIds: string[] = [];
    const orderedMilestones: { milestone: Milestone; candidateIds: string[] }[] = [];
    const matchedIds = new Set<string>();

    if (batch.status !== 'draft') {
      for (const [step, [stage, imageId, offset]] of stages.entries()) {
        const requestKey = `${MARKER}-${step}`;
        const doneOn = addDays(batch.startDate, offset);
        let milestone = existing.find(
          (m) => m.requestKey === requestKey || (m.authorId === null && m.stage === stage),
        );
        if (milestone) matchedIds.add(milestone.id);
        if (doneOn > today) {
          if (milestone) toDeleteIds.push(milestone.id);
          continue;
        }
        const description =
          nursery && step === 2
            ? 'Giữ ẩm giá thể quanh rễ và kiểm tra lá non trong khay ươm.'
            : nursery && step >= 3
              ? [
                  'Kiểm tra rễ bám bầu và lá non, loại cây yếu khỏi khay.',
                  'Chọn cây con khỏe, chưa có hoa, giữ nguyên giá thể quanh rễ.',
                  'Tách nhẹ từng bầu cây, tránh làm đứt rễ non.',
                  'Xếp bầu thẳng trong khay, tưới nhẹ trước khi chuyển cây.',
                ][step - 3]!
              : potted && step >= 5
                ? step === 5
                  ? 'Kiểm tra bộ rễ và độ chắc của giá thể, giữ nguyên cây trong chậu.'
                  : 'Xếp chậu đứng, chèn khoảng trống để bảo vệ cành khi vận chuyển.'
                : STAGE_NOTES[cat]![step]!;
        if (!milestone) {
          milestone = await milestones.save(
            milestones.create({
              batchId: batch.id,
              stage,
              doneOn,
              description,
              requestKey,
              authorId: null,
            }),
          );
          existing.push(milestone);
          matchedIds.add(milestone.id);
        } else if (updateContent) {
          milestone.doneOn = doneOn;
          milestone.description = description;
          await milestones.save(milestone);
        }
        const speciesPackingSupporting =
          cat !== 0 && hasSpeciesStages
            ? [`${CATEGORY_KEYS[cat]}-stage-sorting`, `${CATEGORY_KEYS[cat]}-stage-packing`].filter(
                (id) => Boolean(images.optional(id)),
              )
            : [];
        const supporting =
          !nursery && !potted
            ? cat === 0
              ? (CUC_SUPPORTING[step] ?? [])
              : step === 1 && plantingImageId !== seedling && seedling
                ? [seedling]
                : step === 5 && cat === 1
                  ? ['stage-harvest-hong']
                  : step === 5 && cat === 2
                    ? ['stage-harvest-ly']
                    : step === 6
                      ? speciesPackingSupporting
                      : []
            : [];
        const candidateIds = [imageId, ...supporting].filter((id): id is string => Boolean(id));
        orderedMilestones.push({ milestone, candidateIds });
      }
    } else {
      for (const milestone of existing) {
        if (updateContent) {
          if (milestone.doneOn > today || milestone.doneOn < batch.startDate) {
            milestone.doneOn = batch.startDate;
          }
          milestone.description = STAGE_NOTES[cat]![0]!;
          await milestones.save(milestone);
        }
        orderedMilestones.push({ milestone, candidateIds: ['stage-soil'] });
        matchedIds.add(milestone.id);
      }
    }

    const canonicalStages = new Set<string>(stages.map(([stage]) => stage));
    for (const milestone of existing.filter(
      (m) =>
        m.authorId === null &&
        !matchedIds.has(m.id) &&
        !m.requestKey?.startsWith(MARKER) &&
        !canonicalStages.has(m.stage),
    )) {
      const normalized = milestone.stage.toLocaleLowerCase('vi');
      const step = /làm đất/.test(normalized)
        ? 0
        : /xuống giống/.test(normalized)
          ? 1
          : /thu hoạch/.test(normalized)
            ? 5
            : /đóng gói|phân loại/.test(normalized)
              ? 6
              : /nụ|đèn/.test(normalized)
                ? 3
                : 2;
      const doneOn = addDays(batch.startDate, STAGE_OFFSETS[step]!);
      if (updateContent && batch.status !== 'draft' && doneOn > today) {
        toDeleteIds.push(milestone.id);
        continue;
      }
      if (updateContent) {
        if (batch.status !== 'draft') milestone.doneOn = doneOn;
        milestone.description = STAGE_NOTES[cat]![step]!;
        await milestones.save(milestone);
      }
      const fallbackImage = /làm đất/.test(normalized)
        ? 'stage-soil'
        : /xuống giống/.test(normalized)
          ? seedling
          : /thắp đèn/.test(normalized)
            ? cat === 0
              ? 'stage-lights'
              : 'stage-inspection'
            : /thu hoạch/.test(normalized)
              ? harvestImageId
              : /đóng gói|phân loại/.test(normalized)
                ? hasSpeciesStages
                  ? images.forCategory(cat, 'arrangement')[0]!.id
                  : null
                : 'stage-inspection';
      orderedMilestones.push({
        milestone,
        candidateIds: nursery && step >= 2 ? [] : fallbackImage ? [fallbackImage] : [],
      });
    }

    await deleteSeedMilestones(database, mediaService, toDeleteIds);
    orderedMilestones.sort((a, b) => a.milestone.doneOn.localeCompare(b.milestone.doneOn));
    const usedImageIds = new Set<string>();
    const color = extractColor(batch.name) ?? extractColor(product.name);
    for (const { milestone, candidateIds } of orderedMilestones) {
      const picked: string[] = [];
      for (const id of candidateIds) {
        if (usedImageIds.has(id) || !colorMatchesAsset(color, id)) continue;
        // Ảnh nhiều màu ở công đoạn bó, đóng gói dễ làm bìa sai màu của lô.
        if (color && (ASSET_COLORS[id]?.length ?? 0) > 1) continue;
        usedImageIds.add(id);
        picked.push(id);
      }
      await images.replace(
        'milestone',
        milestone.id,
        picked.map((id) => images.byId(id)),
      );
    }
  }
  log(`Đã bổ sung nhật ký và ảnh công đoạn cho ${demoBatches.length} lô`);

  if (updateContent) {
    const originalSlugs = NEWS_SEED.flatMap((item) => [
      slugify(item.title),
      slugify(originalNewsTitles[item.title] ?? item.title),
    ]);
    const total = await seedNews(app, images, now, today, originalSlugs);
    log(`Đã nạp ${total} tin tức làng hoa`);
  }
  if (firstRun) await enrichTransactions(app, password);
  if (updateContent) {
    for (const [slug, address] of Object.entries(WORKFLOW_ADDRESSES)) {
      await profiles.update({ slug }, { address });
    }
  }
  await seedCommercialPhase1(app, images, log);
  const demoTours = (await database.query('SELECT id, title FROM tour_experiences')) as {
    id: string;
    title: string;
  }[];
  for (const tour of demoTours) {
    const keys = TOUR_EXPERIENCE_PHOTOS[tour.title];
    if (!keys) continue;
    const photos = keys
      .map((key) => images.optional(key))
      .filter((asset): asset is NonNullable<typeof asset> => Boolean(asset));
    if (photos.length > 0) {
      await images.replace(TOUR_EXPERIENCE_PHOTO, tour.id, photos, 'public');
    }
  }
  await metadata.save({ key: CONTENT_MARKER, value: '1' });
  await metadata.save({
    key: MARKER,
    value: `${images.assets.length} ảnh seed; ${retained.length} sản phẩm`,
  });
  log('Đã hoàn tất demo Sunburst. Chạy lại giữ UUID ảnh và không nhân đôi dữ liệu.');
}
