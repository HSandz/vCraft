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
import { NewsPost } from '../../modules/community/news.entity.js';
import { AllocationBatch } from '../../modules/orders/order.entities.js';
import { ImageStore } from '../../modules/media/image-store.js';
import { MediaFile } from '../../modules/media/media.entity.js';
import { MediaService } from '../../modules/media/media.service.js';
import { Batch, Milestone } from '../../modules/traceability/traceability.entities.js';
import type { BatchStatus } from '../../modules/traceability/traceability.entities.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { CATEGORY_NAMES } from './base.js';
import { ARTISANS, NEWS_SEED } from './content.js';
import {
  CARE_NOTES,
  EXTRA_ARTISANS,
  EXTRA_NEWS,
  SEASONS,
  STAGE_NOTES,
  GARDEN_QUOTES,
} from './enrichment-content.js';
import { DemoImages } from './generated-assets.js';
import { uniqueDemoProductSpec } from './product-spec.js';
import {
  newsBody,
  originalNewsTitles,
  profileStory,
  scheduleFor,
  seedSale,
} from './public-content.js';
import { enrichTransactions } from './enrichment-transactions.js';

const MARKER = 'demo-sunburst-v1';
const CONTENT_MARKER = 'demo-redesign-content-v5';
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
const PASSWORD = 'Demo12345';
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

function formatVnDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${Number(d)}/${Number(m)}/${y}`;
}

function batchNameFromProduct(productName: string, harvestOrStart: string): string {
  const [year, monthStr] = harvestOrStart.slice(0, 7).split('-');
  const suffix = ` lứa tháng ${Number(monthStr)}/${year}`;
  return `${productName.slice(0, 120 - suffix.length)}${suffix}`;
}

function batchStory(
  cat: number,
  form: ProductForm,
  flowerTitle: string,
  artisanName: string,
  startDate: string,
  expectedHarvestOn: string | null,
): string {
  const startVn = formatVnDate(startDate);
  const harvestVn = expectedHarvestOn ? formatVnDate(expectedHarvestOn) : 'chưa xác định';
  const body =
    form === 'seedling'
      ? `Lứa cây giống ${flowerTitle} bắt đầu ngày ${startVn}, dự kiến xuất khay ngày ${harvestVn}, được ươm tại ${artisanName}. Cây con được theo dõi bộ rễ và lá non trong khay hoặc bầu đất trước khi tách bầu giao vườn.`
      : form === 'pot'
        ? `Lứa ${flowerTitle} trồng chậu bắt đầu ngày ${startVn}, dự kiến sẵn sàng ngày ${harvestVn}, được chăm tại ${artisanName}. Cây được theo dõi độ chắc của giá thể và dáng tán nguyên chậu trước khi xuất vườn.`
        : form === 'arrangement'
          ? `Lứa ${flowerTitle} bó tại vườn bắt đầu ngày ${startVn}, dự kiến thu hoạch ngày ${harvestVn}, được chăm tại ${artisanName}. ${CARE_NOTES[cat]}`
          : `Lứa ${flowerTitle} bắt đầu ngày ${startVn}, dự kiến thu hoạch ngày ${harvestVn}, được chăm tại ${artisanName}. ${CARE_NOTES[cat]}`;
  return `${GARDEN_QUOTES[cat]}\n\n${body}`;
}

async function deleteSeedMilestones(
  database: DataSource,
  media: MediaService,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  await database.transaction(async (manager) => {
    for (const id of ids) {
      await media.removeAll(manager, 'milestone', id);
    }
    await manager.getRepository(Milestone).delete({ id: In(ids) });
    await manager
      .getRepository(ApplicationMetadata)
      .delete({ key: In(ids.map((id) => `ai:milestone:${id}`)) });
  });
}

/** Chỉ bổ sung dữ liệu demo và ảnh seed; không reset, không đổi API/luồng nghiệp vụ. */
export async function enrichDemo(
  app: INestApplication,
  log: (message: string) => void = () => undefined,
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
          password: PASSWORD,
          fullName: seed.owner,
          phone: `09000004${String(index + 1).padStart(2, '0')}`,
          role: 'artisan',
          status: 'active',
        }),
      );
    }
    let profile = await profiles.findOneBy({ accountId: account.id });
    if (!profile) {
      profile = await profiles.save(
        profiles.create({
          accountId: account.id,
          slug: slugify(seed.name),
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
  for (const profile of demoProfiles) {
    const cat = categoryIndex.get(profile.mainCategoryId)!;
    await images.replace('artisan-avatar', profile.id, [
      images.optional(`${CATEGORY_KEYS[cat]}-hands`) ?? images.forCategory(cat, 'flower')[0]!,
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
      profile.note = null;
      await profiles.save(profile);
    }
    const flower = images.forCategory(cat, 'flower')[0]!;
    await images.replace(
      'artisan-garden',
      profile.id,
      profile.slug === 'hong-som-co-lien'
        ? [flower]
        : [images.forCategory(cat, 'garden')[0]!, flower],
    );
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
      const ranked = [...stock].sort(
        (a, b) =>
          Number(b.status === 'visible') - Number(a.status === 'visible') ||
          Number(b.featured) - Number(a.featured) ||
          Number(b.form === 'seedling') - Number(a.form === 'seedling') ||
          a.slug.localeCompare(b.slug, 'vi'),
      );
      for (const product of ranked.filter((p) => p.categoryId === profile.mainCategoryId)) {
        if ([...keep].filter((p) => p.categoryId === profile.mainCategoryId).length >= 9) break;
        keep.add(product);
      }
      for (const product of ranked) {
        if (keep.size >= 11) break;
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
    for (const [index, product] of [...keep]
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .entries()) {
      const cat = categoryIndex.get(product.categoryId)!;
      const flower = images.forProduct(cat, 'cut', product.name, index)[0]!;
      if (updateContent) {
        const oldSlug = product.slug;
        const { label, ...sale } = seedSale(product, hashInt(product.id));
        const base = `${flower.title} ${label}`;
        const hero = oldSlug === 'cuc-pha-le-vang-cat-canh-vuon-cuc-ong-lam';
        const spec = hero
          ? { name: 'Cúc pha lê vàng cắt cành', specNote: 'Cành dài 60–70 cm', bundleSize: null }
          : uniqueDemoProductSpec(base, sale, usedNames, hashInt(oldSlug));
        Object.assign(product, sale, spec);
        product.description =
          product.form === 'seedling'
            ? 'Cây con trong bầu hoặc khay. Giữ ẩm giá thể sau khi nhận cây.'
            : CARE_NOTES[cat]!;
        product.seasonMonths = product.seasonMonths?.length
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
      await images.replace(
        'product',
        product.id,
        images.forProduct(cat, product.form, product.name, index),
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
      batch.story = batchStory(
        cat,
        product.form,
        flower.title,
        artisanName,
        batch.startDate,
        batch.expectedHarvestOn,
      );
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
      ['Xuống giống', seedling, STAGE_OFFSETS[1]],
      ['Tưới, làm cỏ và chăm sóc', nursery ? null : 'stage-watering', STAGE_OFFSETS[2]],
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
        const supporting =
          !nursery && !potted
            ? cat === 0
              ? (CUC_SUPPORTING[step] ?? [])
              : step === 5 && cat === 1
                ? ['stage-harvest-hong']
                : step === 5 && cat === 2
                  ? ['stage-harvest-ly']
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
    for (const { milestone, candidateIds } of orderedMilestones) {
      const picked: string[] = [];
      for (const id of candidateIds) {
        if (usedImageIds.has(id)) continue;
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

  const news = database.getRepository(NewsPost);
  const admin = await accounts.findOneByOrFail({ role: 'admin' });
  {
    const dayMs = 86_400_000;
    for (const [index, [title, category, scope, imageId, body]] of EXTRA_NEWS.entries()) {
      const base = slugify(title);
      const marker = await metadata.findOneBy({ key: `seed:news:${base}` });
      let post = marker && (await news.findOneBy({ id: marker.value }));
      post ??= await news.findOneBy({ slug: `demo-${base}`, title, authorId: admin.id });
      if (!updateContent) {
        if (post) await images.replace('news', post.id, [images.forNews(imageId)]);
        continue;
      }
      if (!post) {
        let slug = base;
        for (let n = 2; await news.existsBy({ slug }); n++) slug = `${base}-${n}`;
        post = news.create({
          slug,
          title,
          category,
          scope,
          status: 'published',
          authorId: admin.id,
        });
      } else if (post.slug === `demo-${base}` && !(await news.existsBy({ slug: base }))) {
        post.slug = base;
      }
      post.body = newsBody(title, body);
      post.pinned = index === 0;
      post.publishedAt = new Date(now.getTime() - index * 2.35 * dayMs);
      await database.transaction(async (manager) => {
        await manager.save(NewsPost, post);
        await manager.save(ApplicationMetadata, { key: `seed:news:${base}`, value: post.id });
      });
      await images.replace('news', post.id, [images.forNews(imageId)]);
    }
    const originals = [
      'stage-lights',
      'stage-feeding',
      'scene-net-house',
      'stage-inspection',
      'scene-night-market',
      'stage-watering',
    ];
    for (const [index, item] of NEWS_SEED.entries()) {
      const title = originalNewsTitles[item.title] ?? item.title;
      const post = await news.findOneBy([
        { slug: slugify(item.title), authorId: admin.id },
        { slug: slugify(title), authorId: admin.id },
      ]);
      if (!post) continue;
      if (!updateContent) {
        await images.replace('news', post.id, [images.byId(originals[index]!)]);
        continue;
      }
      if (title !== post.title && !(await news.existsBy({ slug: slugify(title) }))) {
        post.title = title;
        post.slug = slugify(title);
      }
      post.body = newsBody(item.title, item.body);
      post.pinned = false;
      post.publishedAt = new Date(now.getTime() - (50 + index) * dayMs);
      await news.save(post);
      await images.replace('news', post.id, [images.byId(originals[index]!)]);
    }
  }
  if (firstRun) await enrichTransactions(app);
  await metadata.save({ key: CONTENT_MARKER, value: '1' });
  await metadata.save({
    key: MARKER,
    value: `${images.assets.length} ảnh seed; ${retained.length} sản phẩm`,
  });
  log('Đã hoàn tất demo Sunburst. Chạy lại giữ UUID ảnh và không nhân đôi dữ liệu.');
}
