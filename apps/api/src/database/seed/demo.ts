import { Order } from '../../modules/orders/order.entities.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { FixedClock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { Account } from '../../modules/auth/account.entity.js';
import { AuthService } from '../../modules/auth/auth.service.js';
import type { AuthUser, FarmMembership } from '../../modules/auth/auth.types.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { Certificate } from '../../modules/artisans/certificate.entity.js';
import { ArtisansService } from '../../modules/artisans/artisans.service.js';
import { slugify } from '../../modules/artisans/profile-rules.js';
import { FlowerCategory, Product } from '../../modules/catalog/catalog.entities.js';
import type { ProductForm, ProductUnit } from '../../modules/catalog/catalog.entities.js';
import { NewsPost } from '../../modules/community/news.entity.js';
import { ImageProcessor } from '../../modules/media/image-processor.js';
import type { ProcessedImage } from '../../modules/media/image-processor.js';
import { MediaService } from '../../modules/media/media.service.js';
import type { UploadedFile } from '../../modules/media/media.service.js';
import { SupplyPlanService } from '../../modules/orders/supply-plan.service.js';
import { OrdersService } from '../../modules/orders/orders.service.js';
import { Bid } from '../../modules/quotations/quotation.entities.js';
import { QuotationsService } from '../../modules/quotations/quotations.service.js';
import type { RequestDto } from '../../modules/quotations/quotations.dto.js';
import { Batch, Milestone } from '../../modules/traceability/traceability.entities.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { CATEGORY_NAMES } from './base.js';
import { uniqueDemoProductSpec } from './product-spec.js';
import { ARTISANS, FLOWER_VARIANTS, FORM_PHRASE, MILESTONE_NOTES, NEWS_SEED } from './content.js';
import { SEASONS } from './enrichment-content.js';

export const DEMO_PASSWORD = 'Demo12345';
const ASSET_DIR = fileURLToPath(new URL('../../../seed-assets/', import.meta.url));

/** Ảnh nguồn theo phân loại hoa (chỉ số trong CATEGORY_NAMES); xem seed-assets/credits.json. */
const POOLS: string[][] = [
  ['f61103982', 'f61104286', 'f61101580', 'f53403152', 'f93318201'],
  ['f148471964', 'f194541123', 'f128522170', 'f85082949'],
  ['f119783665', 'f155379676', 'f196235162'],
  ['f122632448', 'f131793265', 'f165819822', 'f78532129'],
  ['f79784588', 'f88001299', 'f91462930', 'f176737589'],
  ['f80068602', 'f184801443', 'f690331'],
  ['f100605436', 'f178752422', 'f100206579'],
  ['f61101580', 'f53403152', 'f93318201'],
];
const GARDEN_PHOTOS = ['f189628753', 'f88001299', 'f61103982', 'f39702169', 'f179904842'];

/** Bộ sinh số giả ngẫu nhiên cố định để dữ liệu demo giống nhau giữa các lần chạy. */
function rng(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

type Prepared = { file: UploadedFile; image: ProcessedImage };

export async function seedDemo(
  app: INestApplication,
  clock: FixedClock,
  log: (message: string) => void = () => undefined,
  password = DEMO_PASSWORD,
): Promise<void> {
  const dataSource = app.get(DataSource);
  const auth = app.get(AuthService);
  const media = app.get(MediaService);
  const processor = app.get(ImageProcessor);
  const artisansService = app.get(ArtisansService);
  const quotations = app.get(QuotationsService);
  const orders = app.get(OrdersService);
  const supplyPlans = app.get(SupplyPlanService);
  const random = rng(20261114);
  const realNow = new Date();
  const today = vnDate(realNow);
  const stamp = today.slice(2, 7).replace('-', '');

  // ---------- ảnh nguồn: xử lý một lần, dùng lại cho nhiều đối tượng ----------
  const photos = new Map<string, Prepared>();
  const photo = async (id: string): Promise<Prepared> => {
    const cached = photos.get(id);
    if (cached) return cached;
    const buffer = readFileSync(`${ASSET_DIR}photos/${id}.jpg`);
    const prepared = {
      file: { originalname: `${id}.jpg`, mimetype: 'image/jpeg', size: buffer.length, buffer },
      image: await processor.process(buffer),
    };
    photos.set(id, prepared);
    return prepared;
  };
  const attach = async (
    manager: EntityManager,
    type: string,
    id: string,
    ids: string[],
    options: { visibility?: 'public' | 'private'; alt?: string } = {},
  ) => {
    const items = await Promise.all(ids.map(photo));
    return media.attach(manager, { type, id }, items, {
      visibility: options.visibility ?? 'public',
      uploaderId: null,
      alt: options.alt,
    });
  };

  const categories = await dataSource.getRepository(FlowerCategory).find();
  const category = (index: number) => categories.find((c) => c.name === CATEGORY_NAMES[index])!;

  const asUser = (account: Account, farm: FarmMembership | null = null): AuthUser => ({
    id: account.id,
    role: account.role,
    status: account.status,
    email: account.email,
    emailVerifiedAt: account.emailVerifiedAt,
    fullName: account.fullName,
    phone: account.phone,
    organization: account.organization,
    statusReason: account.statusReason,
    sessionId: '',
    farm,
  });

  // ---------- tài khoản khách mua ----------
  const makeBuyer = (email: string, fullName: string, phone: string, organization: string) =>
    dataSource.transaction((manager) =>
      auth.createAccount(manager, {
        email,
        password,
        role: 'member',
        status: 'active',
        fullName,
        phone,
        organization,
      }),
    );
  const buyer1 = await makeBuyer(
    'khachmua1@demo.vbloom.example',
    'Nguyễn Minh Anh',
    '0900000201',
    'Trường Đại học Hoa Mẫu (demo)',
  );
  const buyer2 = await makeBuyer(
    'khachmua2@demo.vbloom.example',
    'Trần Quốc Bình',
    '0900000202',
    'Công ty Sự kiện Hoa Sen (demo)',
  );
  log('Đã tạo 2 khách mua');

  // ---------- nhà vườn Hoạt động ----------
  const artisanAccounts = new Map<string, { account: Account; profile: ArtisanProfile }>();
  for (const [index, seed] of ARTISANS.entries()) {
    const { account, profile } = await dataSource.transaction(async (manager) => {
      const account = await auth.createAccount(manager, {
        email: seed.email,
        password,
        role: 'member',
        status: 'active',
        fullName: seed.owner,
        phone: seed.phone,
      });
      const repo = manager.getRepository(ArtisanProfile);
      const profile = await repo.save(
        repo.create({
          accountId: account.id,
          status: 'active',
          slug: slugify(seed.name),
          bankCode: 'VCB',
          bankAccountNumber: '0000000000',
          bankAccountHolder: 'TAI KHOAN MINH HOA',
          ownerName: seed.owner,
          name: seed.name,
          address: seed.address,
          mainCategoryId: category(seed.main).id,
          note: 'Hồ sơ minh họa cho bản demo.',
          story: seed.story,
          foundedYear: seed.foundedYear,
          generations: seed.generations,
          showPhone: index % 2 === 0,
          lat: seed.lat,
          lng: seed.lng,
          visitEnabled: seed.visit !== 'none',
          visitSchedule:
            // Lịch minh họa theo giờ ban ngày; trạng thái mở phụ thuộc đồng hồ thật.
            seed.visit === 'open' || seed.visit === 'paused'
              ? Array.from({ length: 7 }, (_, day) =>
                  day === 0 ? null : { open: '07:00', close: '17:30' },
                )
              : seed.visit === 'closed'
                ? [null, { open: '08:00', close: '09:00' }, null, null, null, null, null]
                : null,
          visitActivities: seed.activities,
          visitFee: seed.fee,
          visitNotes:
            seed.visit === 'none'
              ? null
              : 'Xin phép chủ vườn trước khi chụp ảnh và không tự ý hái hoa.',
          visitPaused: seed.visit === 'paused',
          visitPausedReason: seed.visit === 'paused' ? 'Đang thu hoạch lứa lớn' : null,
          visitReopenOn: seed.visit === 'paused' ? addDays(today, 5) : null,
          reviewedAt: realNow,
        }),
      );
      await attach(manager, 'artisan-avatar', profile.id, [POOLS[seed.main]![0]!], {
        alt: `Hoa của ${seed.name}`,
      });
      await attach(
        manager,
        'artisan-garden',
        profile.id,
        [
          GARDEN_PHOTOS[index % GARDEN_PHOTOS.length]!,
          POOLS[seed.main]![1] ?? POOLS[seed.main]![0]!,
          GARDEN_PHOTOS[(index + 2) % GARDEN_PHOTOS.length]!,
        ],
        { alt: `Vườn hoa của ${seed.name}` },
      );
      await attach(manager, 'artisan-evidence', profile.id, [GARDEN_PHOTOS[0]!], {
        visibility: 'private',
        alt: 'Minh chứng đăng ký (demo)',
      });
      for (const cert of seed.certificates) {
        await manager.getRepository(Certificate).save({
          artisanId: profile.id,
          name: cert.name,
          issuer: cert.issuer,
          issuedOn: addDays(today, -cert.daysAgo),
          expiresOn: cert.expiresInDays === null ? null : addDays(today, cert.expiresInDays),
          verified: cert.verified,
        });
      }
      return { account, profile };
    });
    await artisansService.refreshReadiness(profile.id);
    artisanAccounts.set(seed.key, { account, profile });
  }
  log(`Đã tạo ${ARTISANS.length} nhà vườn Hoạt động`);

  // ---------- nhà vườn Chờ duyệt, Bị từ chối, Tạm khóa ----------
  const extra = async (
    email: string,
    owner: string,
    name: string,
    phone: string,
    status: 'pending' | 'rejected' | 'active',
    reason: string | null,
  ) =>
    dataSource.transaction(async (manager) => {
      const account = await auth.createAccount(manager, {
        email,
        password,
        role: 'member',
        status: 'active',
        fullName: owner,
        phone,
      });
      const repo = manager.getRepository(ArtisanProfile);
      const profile = await repo.save(
        repo.create({
          accountId: account.id,
          status,
          statusReason: status === 'rejected' ? reason : null,
          slug: slugify(name),
          ownerName: owner,
          name,
          address: 'Xóm Hạ, phường Tây Tựu, Hà Nội',
          mainCategoryId: category(1).id,
          note: 'Hồ sơ minh họa cho bản demo.',
          reviewReason: status === 'rejected' ? reason : null,
          story:
            status === 'active'
              ? 'Vườn hồng cổ của gia đình trồng nhiều giống hồng cho hương thơm đậm, đang tạm ngưng để bảo trì hệ thống nhà lưới và chờ BQL xem xét.'
              : null,
          lat: status === 'active' ? 21.0705 : null,
          lng: status === 'active' ? 105.7355 : null,
        }),
      );
      await attach(
        manager,
        'artisan-evidence',
        profile.id,
        [GARDEN_PHOTOS[1]!, GARDEN_PHOTOS[2]!],
        {
          visibility: 'private',
          alt: 'Minh chứng đăng ký (demo)',
        },
      );
      return { account, profile };
    });
  await extra(
    'vuonhoamoi@demo.vbloom.example',
    'Lương Văn Mới',
    'Vườn Hoa Mới Minh Khai',
    '0900000301',
    'pending',
    null,
  );
  await extra(
    'hoavuonpho@demo.vbloom.example',
    'Ngô Thị Phố',
    'Hoa Vườn Phố',
    '0900000302',
    'rejected',
    'Ảnh minh chứng chưa thể hiện được vườn nằm trong phường Tây Tựu. Vui lòng bổ sung ảnh vườn và giấy xác nhận thành viên.',
  );
  const suspended = await extra(
    'vuonhongxua@demo.vbloom.example',
    'Kiều Văn Xưa',
    'Vườn Hồng Xưa',
    '0900000303',
    'active',
    null,
  );
  await artisansService.refreshReadiness(suspended.profile.id);
  log('Đã tạo hồ sơ Chờ duyệt, Bị từ chối và Tạm khóa');

  // ---------- 200 sản phẩm hoa và mỗi sản phẩm một lô đã công bố ----------
  const products: Product[] = [];
  const batchRows: Batch[] = [];
  const milestoneRows: Milestone[] = [];
  let batchCounter = 100;
  const forms: ProductForm[] = [
    'cut',
    'cut',
    'cut',
    'cut',
    'cut',
    'cut',
    'pot',
    'arrangement',
    'arrangement',
    'seedling',
  ];
  const productPlan: {
    owner: { account: Account; profile: ArtisanProfile };
    main: number;
    cat: number;
    count: number;
  }[] = [];
  for (const [index, seed] of ARTISANS.entries()) {
    const owner = artisanAccounts.get(seed.key)!;
    productPlan.push({ owner, main: seed.main, cat: seed.main, count: 12 });
    productPlan.push({ owner, main: seed.main, cat: (index + 1) % 8, count: 6 });
    productPlan.push({ owner, main: seed.main, cat: (index + 2) % 8, count: 6 });
  }
  productPlan.push({ owner: suspended, main: 1, cat: 1, count: 8 });

  const usedNames = new Map<string, Set<string>>();
  // Giữ cách tạo slug cũ để liên kết đã dùng trong dữ liệu demo giữ nguyên.
  const legacyNames = new Set<string>();
  const productRepo = dataSource.getRepository(Product);
  for (const plan of productPlan) {
    for (let n = 0; n < plan.count; n++) {
      const variants = FLOWER_VARIANTS[plan.cat]!;
      const form = forms[Math.floor(random() * forms.length)]!;
      const phrases = FORM_PHRASE[form];
      let legacyName = `${variants[(n + Math.floor(random() * 3)) % variants.length]} ${phrases[Math.floor(random() * phrases.length)]}`;
      const baseName = legacyName;
      const key = `${plan.owner.profile.id}:${legacyName}`;
      if (legacyNames.has(key)) legacyName = `${legacyName} loại ${n + 2}`;
      legacyNames.add(`${plan.owner.profile.id}:${legacyName}`);
      let unit: ProductUnit;
      let price: number;
      let bundleSize: number | null = null;
      if (form === 'cut') {
        if (random() < 0.45) {
          unit = 'bo';
          bundleSize = random() < 0.5 ? 10 : 20;
          price = (3 + Math.floor(random() * 9)) * 10000;
        } else {
          unit = 'canh';
          price = (2 + Math.floor(random() * 8)) * 1000;
        }
      } else if (form === 'arrangement') {
        unit = random() < 0.5 ? 'lang' : 'bo';
        if (unit === 'bo') bundleSize = 15;
        price = (15 + Math.floor(random() * 40)) * 10000;
      } else {
        unit = 'chau';
        price = (6 + Math.floor(random() * 20)) * 10000;
      }
      const names = usedNames.get(plan.owner.profile.id) ?? new Set<string>();
      usedNames.set(plan.owner.profile.id, names);
      const specification =
        legacyName === baseName && !names.has(baseName)
          ? {
              name: baseName,
              specNote: form === 'cut' ? 'Cành dài 60–70 cm, nụ vừa hé' : null,
              bundleSize,
            }
          : uniqueDemoProductSpec(baseName, { form, unit, bundleSize }, names, n);
      const { name, specNote } = specification;
      names.add(name);
      const months = [...SEASONS[plan.cat]!];
      const status =
        plan.owner === suspended
          ? 'visible'
          : random() < 0.06
            ? 'draft'
            : random() < 0.05
              ? 'hidden'
              : 'visible';
      products.push(
        productRepo.create({
          artisanId: plan.owner.profile.id,
          slug: `${slugify(legacyName)}-${slugify(plan.owner.profile.name).slice(0, 14)}-${products.length + 1}`.slice(
            0,
            140,
          ),
          name,
          categoryId: category(plan.cat).id,
          form,
          description: `${name} do ${plan.owner.profile.name} trồng tại Tây Tựu. Hoa được cắt vào sáng sớm, phân loại theo chiều dài cành và giữ ẩm khi vận chuyển. Giữ hoa tươi lâu hơn bằng cách cắt chéo gốc cành và thay nước sạch mỗi ngày.`,
          unit,
          bundleSize: specification.bundleSize,
          specNote,
          referencePrice: price,
          priceUpdatedAt: new Date(realNow.getTime() - Math.floor(random() * 20) * 86_400_000),
          minWholesaleQty: random() < 0.5 ? 100 : null,
          seasonMonths: months,
          status,
          featured: random() < 0.08,
        }),
      );
    }
  }
  // Sản phẩm trọng tâm của kịch bản truy xuất (KB-02).
  products[0]!.name = 'Cúc pha lê vàng cắt cành';
  products[0]!.slug = 'cuc-pha-le-vang-cat-canh-vuon-cuc-ong-lam';
  products[0]!.unit = 'canh';
  products[0]!.bundleSize = null;
  products[0]!.status = 'visible';
  products[0]!.referencePrice = 4500;
  products[0]!.featured = true;
  const savedProducts = await productRepo.save(products, { chunk: 50 });
  await dataSource
    .getRepository(ApplicationMetadata)
    .save(savedProducts.map(({ id }) => ({ key: `seed:product:${id}`, value: '1' })));
  log(`Đã tạo ${savedProducts.length} sản phẩm hoa`);

  await dataSource.transaction(async (manager) => {
    for (const [index, product] of savedProducts.entries()) {
      const catIndex = categories.findIndex((c) => c.id === product.categoryId);
      const pool = POOLS[catIndex === -1 ? 0 : Math.min(catIndex, 7)]!;
      const pick = (offset: number) => pool[(index + offset) % pool.length]!;
      await attach(
        manager,
        'product',
        product.id,
        [pick(0), pick(1), ...(index % 3 === 0 ? [pick(2)] : [])],
        {
          alt: product.name,
        },
      );
      if (product.status === 'draft') continue;
      const start = addDays(today, -(25 + (index % 20)));
      const batch =
        batchRows[
          batchRows.push(
            manager.getRepository(Batch).create({
              code: `TT-${stamp}-${String(batchCounter++).padStart(4, '0')}`,
              productId: product.id,
              artisanId: product.artisanId,
              name: `Lứa ${product.name.toLowerCase()} đợt ${1 + (index % 4)}`.slice(0, 120),
              variety: null,
              area: `Ruộng số ${1 + (index % 12)}`,
              startDate: start,
              story: `Lứa hoa được trồng từ ngày ${start.split('-').reverse().join('/')} và chăm sóc theo quy trình của gia đình. Nhật ký bên dưới ghi lại các công đoạn chính cùng ảnh chụp ngoài ruộng.`,
              status: 'published',
              publishedAt: realNow,
              contentUpdatedAt: realNow,
            }),
          ) - 1
        ]!;
      void batch;
    }
    const saved = await manager.getRepository(Batch).save(batchRows, { chunk: 50 });
    for (const [index, batch] of saved.entries()) {
      const product = savedProducts.find((p) => p.id === batch.productId)!;
      const catIndex = categories.findIndex((c) => c.id === product.categoryId);
      const pool = POOLS[catIndex === -1 ? 0 : Math.min(catIndex, 7)]!;
      for (const [step, stage] of ['Xuống giống', 'Thu hoạch (cắt cành)'].entries()) {
        const milestone = await manager.getRepository(Milestone).save({
          batchId: batch.id,
          stage,
          doneOn: addDays(batch.startDate, step === 0 ? 1 : 18),
          description: MILESTONE_NOTES[step === 0 ? 1 : 5]!,
        });
        await attach(manager, 'milestone', milestone.id, [pool[(index + step) % pool.length]!], {
          alt: `${stage} — ${batch.name}`,
        });
      }
    }
    void milestoneRows;
  });
  log(`Đã tạo ${batchRows.length} lô hoa đã công bố`);

  // ---------- lô trọng tâm: 6 lô nhiều mốc, lô đóng, nháp, thu hồi (SRS 10.1) ----------
  const heroBatches: {
    code: string;
    key: string;
    product?: string;
    name: string;
    status: 'published' | 'closed' | 'draft' | 'revoked';
    milestones: number;
    reason?: string;
  }[] = [
    {
      code: '0001',
      key: 'a0',
      product: 'Cúc pha lê vàng cắt cành',
      name: 'Lứa Tết Đinh Mùi 2027',
      status: 'published',
      milestones: 6,
    },
    {
      code: '0002',
      key: 'a0',
      product: 'Cúc pha lê vàng cắt cành',
      name: 'Lứa 20/11 năm 2026',
      status: 'published',
      milestones: 5,
    },
    { code: '0003', key: 'a1', name: 'Lứa hồng tặng 8/3', status: 'published', milestones: 5 },
    { code: '0004', key: 'a2', name: 'Lứa ly Tiber đón khách', status: 'published', milestones: 4 },
    {
      code: '0005',
      key: 'a3',
      name: 'Lứa đồng tiền nhiều màu',
      status: 'published',
      milestones: 4,
    },
    {
      code: '0006',
      key: 'a4',
      name: 'Lứa thược dược đông xuân',
      status: 'published',
      milestones: 5,
    },
    { code: '0007', key: 'a5', name: 'Lứa cát tường mùa thu', status: 'closed', milestones: 4 },
    { code: '0008', key: 'a0', name: 'Lứa cúc xuân (đang soạn)', status: 'draft', milestones: 1 },
    {
      code: '0009',
      key: 'a6',
      name: 'Lứa lay ơn đỏ vụ thu',
      status: 'revoked',
      milestones: 4,
      reason: 'Ảnh nhật ký không thuộc lô này',
    },
  ];
  await dataSource.transaction(async (manager) => {
    for (const [index, spec] of heroBatches.entries()) {
      const owner = artisanAccounts.get(spec.key)!;
      const seedIndex = ARTISANS.findIndex((a) => a.key === spec.key);
      const mainCat = ARTISANS[seedIndex]!.main;
      const product = spec.product
        ? savedProducts.find((p) => p.artisanId === owner.profile.id && p.name === spec.product)!
        : savedProducts.find(
            (p) =>
              p.artisanId === owner.profile.id &&
              p.categoryId === category(mainCat).id &&
              p.status === 'visible',
          )!;
      const start = addDays(today, -(spec.milestones * 6 + 6));
      const batch = await manager.getRepository(Batch).save(
        manager.getRepository(Batch).create({
          code: `TT-${stamp}-${spec.code}`,
          productId: product.id,
          artisanId: owner.profile.id,
          name: spec.name,
          variety: 'Giống chọn lọc của gia đình',
          area: `Nhà lưới số ${index + 1}`,
          startDate: start,
          expectedQty: 3000 + index * 500,
          expectedUnit: 'canh',
          expectedHarvestOn: addDays(start, 75),
          story:
            spec.status === 'draft'
              ? null
              : `Lứa hoa "${spec.name}" của ${owner.profile.name} được trồng theo lứa riêng: làm đất, xuống giống, chăm sóc rồi thu hoạch vào đúng thời điểm hoa đạt độ nở đẹp nhất. Mọi bó cùng lô dùng chung một mã QR, quét mã để xem lại toàn bộ quá trình từ ngày đầu tiên.`,
          status: spec.status,
          publishedAt: spec.status === 'draft' ? null : realNow,
          closedAt: spec.status === 'closed' ? realNow : null,
          statusBeforeRevoke: spec.status === 'revoked' ? 'published' : null,
          revokeReason: spec.reason ?? null,
          contentUpdatedAt: realNow,
        }),
      );
      const pool = POOLS[mainCat]!;
      for (let step = 0; step < spec.milestones; step++) {
        const milestone = await manager.getRepository(Milestone).save({
          batchId: batch.id,
          stage: [
            'Làm đất, lên luống',
            'Xuống giống',
            'Chăm sóc: tưới, bón phân, làm cỏ',
            'Điều khiển sinh trưởng: thắp đèn, bấm ngọn, tỉa nụ',
            'Thu hoạch (cắt cành)',
            'Phân loại, bó, đóng gói',
          ][step]!,
          doneOn: addDays(start, step * 6 + 1),
          description: MILESTONE_NOTES[[0, 1, 2, 3, 5, 6][step]!]!,
        });
        const ids = [
          pool[(index + step) % pool.length]!,
          ...(step % 2 === 0 ? [pool[(index + step + 1) % pool.length]!] : []),
          ...(step === 4 ? [GARDEN_PHOTOS[1]!] : []),
        ];
        await attach(manager, 'milestone', milestone.id, ids, {
          alt: `Công đoạn ${step + 1} — ${spec.name}`,
        });
      }
    }
  });
  log('Đã tạo các lô trọng tâm (6 công bố, 1 đóng, 1 nháp, 1 thu hồi)');

  // Nhà vườn Tạm khóa: dùng đúng luồng nghiệp vụ để phiên và chào giá bị xử lý như thật.
  await artisansService.suspendFarm(
    suspended.profile.id,
    (await dataSource.getRepository(Account).findOneByOrFail({ role: 'admin' })).id,
    'Bị phản ánh bán hoa không đúng nguồn gốc; BQL đang xác minh.',
  );

  // ---------- luồng báo giá và đơn hàng: dùng chính các service nghiệp vụ với đồng hồ giả ----------
  const user = (key: string) => {
    const { account, profile } = artisanAccounts.get(key)!;
    return asUser(account, {
      id: profile.id,
      slug: profile.slug,
      name: profile.name,
      status: 'active',
      isOwner: true,
    });
  };
  const admin = asUser(await dataSource.getRepository(Account).findOneByOrFail({ role: 'admin' }));
  const b1 = asUser(buyer1);
  const b2 = asUser(buyer2);
  const reqBase = (buyerUser: AuthUser, extraFields: Partial<RequestDto>): RequestDto => ({
    categoryId: category(0).id,
    title: 'Yêu cầu báo giá',
    specification: 'Hoa tươi cắt sáng, cành dài 60–70 cm, nụ vừa hé, bó 20 cành.',
    quantity: 1000,
    unit: 'canh',
    neededOn: addDays(vnDate(clock.now()), 20),
    receiveMethod: 'pickup',
    scope: 'general',
    contactName: buyerUser.fullName,
    contactPhone: buyerUser.phone ?? '',
    contactEmail: buyerUser.email,
    ...extraFields,
  });
  const sendRequest = async (buyerUser: AuthUser, fields: Partial<RequestDto>) => {
    const draft = await quotations.createDraft(buyerUser, reqBase(buyerUser, fields));
    await quotations.send(buyerUser, draft.id);
    return draft.id;
  };
  const day = (offset: number) => addDays(vnDate(clock.now()), offset);
  const placeBid = (
    key: string,
    requestId: string,
    unitPrice: number,
    quantity: number,
    deliverIn: number,
    validIn = 12,
  ) =>
    quotations.submitBid(user(key), requestId, {
      unitPrice,
      quantity,
      deliverableOn: day(deliverIn),
      validUntil: day(validIn),
      note: 'Giá đã gồm bó và đóng thùng giữ ẩm.',
    });
  const bidOf = (requestId: string, key: string) =>
    dataSource
      .getRepository(Bid)
      .findOneByOrFail({ requestId, artisanId: artisanAccounts.get(key)!.profile.id });

  // 12 ngày trước: các yêu cầu đã trôi qua theo thời gian.
  clock.set(new Date(realNow.getTime() - 12 * 86_400_000));
  await sendRequest(b2, {
    title: 'Hoa hồng trang trí tiệc cưới',
    categoryId: category(1).id,
    quantity: 800,
    unit: 'bo',
    neededOn: day(20),
  });
  const lateReq = await sendRequest(b1, {
    title: 'Cúc thùng cho siêu thị',
    quantity: 600,
    scope: 'targeted',
    targetArtisanSlug: artisanAccounts.get('a0')!.profile.slug,
    neededOn: day(9),
  });
  await placeBid('a0', lateReq, 4200, 600, 8, 9);
  const lateOrder = await orders.acceptBid(b1, lateReq, (await bidOf(lateReq, 'a0')).id, 1);
  await dataSource.getRepository(Order).update(lateOrder.id, { status: null, depositDueAt: null });
  const doneReq = await sendRequest(b1, {
    title: '300 bó hồng cho khách sạn',
    categoryId: category(1).id,
    quantity: 300,
    unit: 'bo',
    scope: 'targeted',
    targetArtisanSlug: artisanAccounts.get('a1')!.profile.slug,
    neededOn: day(10),
  });
  await placeBid('a1', doneReq, 46000, 300, 9, 10);
  const doneOrder = await orders.acceptBid(b1, doneReq, (await bidOf(doneReq, 'a1')).id, 1);
  await dataSource.getRepository(Order).update(doneOrder.id, { status: null, depositDueAt: null });
  await orders.startAllocation(user('a1'), doneOrder.allocations[0]!.id);
  clock.set(new Date(realNow.getTime() - 7 * 86_400_000));
  await orders.deliver(user('a1'), doneOrder.allocations[0]!.id, {
    deliveredOn: day(0),
    deliveredQty: 300,
  });
  await orders.confirmReceived(b1, doneOrder.allocations[0]!.id);
  log('Đã tạo yêu cầu Không thành, đơn trễ hạn, đơn đã giao');

  // 2 ngày trước: đơn lớn nhiều hộ (KB-03 đã chạy một phần).
  clock.set(new Date(realNow.getTime() - 2 * 86_400_000));
  const lyReq = await sendRequest(b2, {
    title: 'Hoa ly cho hội nghị',
    categoryId: category(2).id,
    quantity: 2000,
    neededOn: day(12),
  });
  await placeBid('a2', lyReq, 4500, 1000, 8);
  await placeBid('a1', lyReq, 4300, 800, 8);
  await placeBid('a0', lyReq, 4800, 700, 9);
  await quotations.requestCoordination(b2, lyReq);
  const lyPlan = await supplyPlans.createPlan(admin, lyReq, {
    lines: [
      { bidId: (await bidOf(lyReq, 'a2')).id, quantity: 1000 },
      { bidId: (await bidOf(lyReq, 'a1')).id, quantity: 800 },
      { bidId: (await bidOf(lyReq, 'a0')).id, quantity: 200 },
    ],
    note: 'Ưu tiên hộ có giá thấp và giao sớm.',
  });
  const lySent = await supplyPlans.sendPlan(admin, lyPlan.id, lyPlan.version);
  const lyOrder = await orders.acceptPlan(b2, lyReq, lySent.id, lySent.version, false);
  await dataSource.getRepository(Order).update(lyOrder.id, { status: null, depositDueAt: null });
  for (const key of ['a2', 'a1']) {
    const allocation = lyOrder.allocations.find(
      (a) => a.artisan?.slug === artisanAccounts.get(key)!.profile.slug,
    )!;
    await orders.startAllocation(user(key), allocation.id);
    if (key === 'a2')
      await orders.deliver(user(key), allocation.id, { deliveredOn: day(0), deliveredQty: 1000 });
  }
  log('Đã tạo đơn ly nhiều hộ đang In Production (1/3 phần đã giao)');

  // Hôm nay: các yêu cầu đang mở để trình diễn.
  clock.set(realNow);
  await quotations.createDraft(
    b1,
    reqBase(b1, { title: 'Hoa cúc cho lễ khai giảng', quantity: 1200 }),
  );
  await sendRequest(b2, { title: 'Hoa cúc trang trí hội nghị', quantity: 1500, neededOn: day(25) });
  const kb03 = await sendRequest(b1, {
    title: 'Hoa cúc vàng cho lễ 20/11',
    quantity: 5000,
    neededOn: day(30),
    specification: 'Cúc vàng cắt cành, dài 60–70 cm, nụ vừa hé, bó 20 cành, giao tại trường học.',
  });
  await placeBid('a0', kb03, 3200, 2000, 20);
  await placeBid('a6', kb03, 3300, 2500, 22);
  await placeBid('a7', kb03, 3500, 1500, 25);

  const dongTien = await sendRequest(b2, {
    title: 'Hoa đồng tiền cho triển lãm',
    categoryId: category(3).id,
    quantity: 4000,
    neededOn: day(28),
  });
  await placeBid('a3', dongTien, 2800, 1800, 16);
  await placeBid('a2', dongTien, 3000, 1700, 18);
  await placeBid('a1', dongTien, 3100, 1000, 20);
  await quotations.requestCoordination(b2, dongTien);
  const partial = await supplyPlans.createPlan(admin, dongTien, {
    lines: [
      { bidId: (await bidOf(dongTien, 'a3')).id, quantity: 1800 },
      { bidId: (await bidOf(dongTien, 'a2')).id, quantity: 1700 },
    ],
    note: 'Hộ thứ ba giao muộn hơn ngày khách cần nên chưa đưa vào; cung ứng thiếu 500 cành.',
  });
  await supplyPlans.sendPlan(admin, partial.id, partial.version);

  const thuoc = await sendRequest(b1, {
    title: 'Thược dược cho khu du lịch',
    categoryId: category(4).id,
    quantity: 2500,
    neededOn: day(26),
  });
  await placeBid('a4', thuoc, 5200, 1500, 18);
  await placeBid('a3', thuoc, 5400, 1200, 20);
  await quotations.requestCoordination(b1, thuoc);

  const cancelled = await sendRequest(b1, {
    title: 'Hoa lay ơn cho tiệc cuối tuần',
    categoryId: category(6).id,
    quantity: 400,
    neededOn: day(20),
  });
  await quotations.cancel(b1, cancelled, 'Đổi kế hoạch sự kiện');

  const direct = await sendRequest(b1, {
    title: '300 bó hồng cho nhà hàng',
    categoryId: category(1).id,
    quantity: 300,
    unit: 'bo',
    scope: 'targeted',
    targetArtisanSlug: artisanAccounts.get('a1')!.profile.slug,
    neededOn: day(21),
  });
  await placeBid('a1', direct, 48000, 300, 14);
  // Trình diễn tài khoản chung: chủ vườn a3 đồng thời là bên mua, gửi yêu cầu báo giá cho vườn a1 (dữ liệu demo).
  await sendRequest(user('a3'), {
    title: '150 bó hồng bổ sung cho vườn tham quan',
    categoryId: category(1).id,
    quantity: 150,
    unit: 'bo',
    scope: 'targeted',
    targetArtisanSlug: artisanAccounts.get('a1')!.profile.slug,
    neededOn: day(18),
  });
  log('Đã tạo các yêu cầu đang mở để trình diễn KB-03, KB-04');

  // ---------- tin cộng đồng ----------
  const news = dataSource.getRepository(NewsPost);
  const adminAccount = await dataSource.getRepository(Account).findOneByOrFail({ role: 'admin' });
  for (const [index, item] of NEWS_SEED.entries()) {
    const expired = 'expired' in item && item.expired === true;
    const published = await news.save(
      news.create({
        slug: slugify(item.title),
        title: item.title,
        category: item.category,
        body: item.body,
        scope: item.scope,
        status: 'published',
        pinned: item.pinned,
        effectiveFrom: item.window
          ? new Date(realNow.getTime() + (expired ? -12 : 1) * 86_400_000)
          : null,
        effectiveTo: item.window
          ? new Date(realNow.getTime() + (expired ? -5 : 3) * 86_400_000)
          : null,
        publishedAt: new Date(realNow.getTime() - index * 3_600_000 * 7),
        authorId: adminAccount.id,
      }),
    );
    if (index === 4 || index === 3) {
      await dataSource.transaction((manager) =>
        attach(manager, 'news', published.id, [index === 4 ? 'f39702169' : 'f61103982'], {
          alt: item.title,
        }),
      );
    }
  }
  await news.save(
    news.create({
      slug: 'du-kien-lich-hop-cac-ho-trong-hoa-dau-vu',
      title: 'Dự kiến lịch họp các hộ trồng hoa đầu vụ',
      category: 'thong-bao-chung',
      body: 'Ban quản lý làng hoa dự kiến tổ chức buổi họp phổ biến kế hoạch xuống giống và điều tiết nước tưới đầu vụ; thời gian cụ thể sẽ công bố sau khi chốt hội trường.',
      scope: 'public',
      status: 'draft',
      authorId: adminAccount.id,
    }),
  );
  log('Đã tạo tin cộng đồng');

  await dataSource.getRepository(ApplicationMetadata).save({ key: 'demo', value: '1' });
}
