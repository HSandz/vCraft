import { AuthService } from '../../../modules/auth/auth.service.js';
import { Account, type Role } from '../../../modules/auth/account.entity.js';
import type { AuthUser } from '../../../modules/auth/auth.types.js';
import { SavedAddress } from '../../../modules/auth/profile.entity.js';
import { ArtisanProfile } from '../../../modules/artisans/artisan-profile.entity.js';
import { FarmChangeRequest } from '../../../modules/artisans/farm-change-request.entity.js';
import { ArtisansService } from '../../../modules/artisans/artisans.service.js';
import { Certificate } from '../../../modules/artisans/certificate.entity.js';
import { FarmProductService } from '../../../modules/catalog/farm-products.service.js';
import { ProductVariantService } from '../../../modules/catalog/product-variants.service.js';
import { PRODUCT_OWNER } from '../../../modules/catalog/catalog-queries.js';
import { Batch, Milestone } from '../../../modules/traceability/traceability.entities.js';
import {
  MILESTONE_OWNER,
  TraceabilityService,
} from '../../../modules/traceability/traceability.service.js';
import { RetailService } from '../../../modules/retail/retail.service.js';
import { addDays } from '../../../common/dates.js';
import { CARE_NOTES, SEASONS, STAGE_NOTES } from '../enrichment-content.js';
import { seedAuthUser } from '../seed-user.js';
import { referencePrice, visitWeek } from '../village.js';
import {
  BUYERS,
  CHANGE_REQUESTS,
  EDGE_ACCOUNTS,
  EXTRA_OPERATORS,
  NEW_FARMS,
  PENDING_FARMS,
  REJECTED_FARMS,
  SHOWCASE_BUYER,
  SHOWCASE_STAFF,
  type FarmSeed,
} from './content.js';
import { DEMO_DOMAIN, assetKey, type ShowcaseContext } from './context.js';

/** Số ngày lịch sử của bộ trình diễn: hơn 12 tháng để bộ lọc "12 tháng" và kỳ so sánh trước đó có số liệu. */
export const HISTORY_DAYS = 400;

const STAGES = [
  ['Làm đất, lên luống', 'soil'],
  ['Xuống giống', 'planting'],
  ['Chăm sóc: tưới, bón phân, làm cỏ', 'care'],
  ['Điều khiển sinh trưởng: thắp đèn, bấm ngọn, tỉa nụ', 'buds'],
  ['Thu hoạch (cắt cành)', 'harvest'],
  ['Phân loại, bó, đóng gói', 'packing'],
] as const;
const roundTo = (value: number, step: number) => Math.max(step, Math.round(value / step) * step);

export async function createPeople(ctx: ShowcaseContext, password: string): Promise<void> {
  const auth = ctx.app.get(AuthService);
  let phone = 800;
  const create = (key: string, fullName: string, role: Role, extra: object = {}) =>
    ctx.db.transaction((manager) =>
      auth.createAccount(manager, {
        email: `${key}${DEMO_DOMAIN}`,
        fullName,
        phone: `0900000${phone++}`,
        password,
        role,
        status: 'active',
        ...extra,
      }),
    );

  for (const [index, seed] of [SHOWCASE_BUYER, ...BUYERS].entries()) {
    // Khách đến rải đều trong năm, không cùng một ngày.
    ctx.setClock(index < 14 ? HISTORY_DAYS - index : HISTORY_DAYS - index * 7, 9 + (index % 10));
    const account = await create(seed.key, seed.name, 'member', {
      organization: seed.organization,
    });
    await ctx.manager.save(
      ctx.manager.create(SavedAddress, {
        accountId: account.id,
        label: seed.organization ? 'Cửa hàng' : 'Nhà riêng',
        recipientName: seed.name,
        recipientPhone: account.phone!,
        address: seed.address,
        ward: seed.ward,
        district: seed.district,
        isDefault: true,
      }),
    );
    if (seed.organization)
      await ctx.db.query(
        `INSERT INTO business_profiles ("accountId","companyName","taxCode","billingAddress","invoiceEmail")
          VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("accountId") DO NOTHING`,
        [
          account.id,
          seed.organization,
          `01000${String(10000 + index)}`,
          `${seed.address}, ${seed.ward}, ${seed.district}, Hà Nội`,
          account.email,
        ],
      );
  }

  ctx.setClock(HISTORY_DAYS, 8);
  const admin = await ctx.account('super-admin');
  for (const seed of EXTRA_OPERATORS) {
    const account = await create(seed.key, seed.name, seed.role);
    if (seed.suspend) await auth.suspend(account.id, admin.id, seed.suspend);
  }
  for (const [index, seed] of EDGE_ACCOUNTS.entries()) {
    ctx.setClock(60 - index * 11, 14);
    const account = await create(seed.key, seed.name, 'member', { unverified: seed.unverified });
    if (seed.suspend) {
      ctx.setClock(20 - index * 3, 10);
      await auth.suspend(account.id, admin.id, seed.suspend);
    }
  }
}

/** Nộp hồ sơ bằng đúng luồng của người dùng rồi để Ban quản lý duyệt, từ chối hoặc chờ. */
async function apply(
  ctx: ShowcaseContext,
  password: string,
  seed: {
    key: string;
    name: string;
    owner: string;
    address: string;
    note: string;
    category: number;
  },
): Promise<{ user: AuthUser; profileId: string }> {
  const phone = `09000009${String(ctx.random(90) + 10)}`;
  const account = await ctx.db.transaction((manager) =>
    ctx.app.get(AuthService).createAccount(manager, {
      email: `${seed.key}${DEMO_DOMAIN}`,
      fullName: seed.owner,
      phone,
      password,
      role: 'member',
      status: 'active',
    }),
  );
  const user = await seedAuthUser(ctx.manager, account);
  const evidence = await ctx.file(`${assetKey(seed.category)}-garden`);
  const { profileId } = await ctx.app.get(ArtisansService).apply(
    user,
    {
      ownerName: seed.owner,
      phone,
      name: seed.name,
      address: seed.address,
      mainCategoryId: ctx.category(seed.category).id,
      note: seed.note,
      bankCode: 'VCB',
      bankAccountNumber: '0000000000',
      bankAccountHolder: 'TAI KHOAN MINH HOA',
    },
    [evidence],
  );
  return { user, profileId };
}

export async function createFarms(ctx: ShowcaseContext, password: string): Promise<void> {
  const artisans = ctx.app.get(ArtisansService);
  const moderator = await ctx.account('moderator');
  for (const [index, seed] of NEW_FARMS.entries()) {
    ctx.setClock(HISTORY_DAYS - 4 - index * 2, 9);
    const { profileId } = await apply(ctx, password, {
      ...seed,
      category: seed.categories[0]!,
      note: 'Hộ trồng hoa tại Tây Tựu, đăng ký bán trực tiếp cho tiệm hoa và khách lẻ.',
    });
    ctx.setClock(HISTORY_DAYS - 5 - index * 2, 15);
    await artisans.decide(profileId, moderator.id, 1, { approve: true });
    const main = assetKey(seed.categories[0]!);
    await ctx.manager.update(ArtisanProfile, profileId, {
      story: seed.story,
      foundedYear: seed.foundedYear,
      generations: seed.generations,
      showPhone: index % 2 === 0,
      lat: seed.lat,
      lng: seed.lng,
      codEnabled: true,
      visitEnabled: true,
      visitSchedule: visitWeek([
        '07:00-12:00',
        null,
        '06:30-17:00',
        '06:30-17:00',
        '06:30-17:00',
        '06:30-17:00',
        '06:30-17:30',
      ]),
      visitActivities: ['tham-quan-vuon', 'chup-anh', 'mua-hoa-tai-vuon'],
      visitFee: seed.visitFee,
      visitNotes: 'Đi theo lối giữa luống, hỏi chủ vườn trước khi chạm vào hoa.',
    });
    await ctx.images.replace('artisan-avatar', profileId, [ctx.images.byId(`${main}-keeper`)]);
    await ctx.images.replace(
      'artisan-garden',
      profileId,
      [
        `${main}-garden`,
        [
          'storefront-mixed-terrace',
          'storefront-hong-greenhouse',
          'cat-tuong-lifestyle',
          'cuc-pot',
        ][index]!,
        ...seed.categories.slice(0, 3).map((category) => `${assetKey(category)}-flower-02`),
      ].map((id) => ctx.images.byId(id)),
    );
    await ctx.manager.save(
      ctx.manager.create(Certificate, {
        artisanId: profileId,
        name: 'Chứng nhận canh tác hoa sạch',
        issuer: 'Nhóm đánh giá canh tác sạch Tây Tựu',
        issuedOn: ctx.day(200 - index * 10),
        expiresOn: addDays(ctx.today, 165 + index * 10),
        verified: index !== 2,
      }),
    );
    await artisans.refreshReadiness(profileId);
    const user = await ctx.account(seed.key);
    await createCatalog(ctx, seed, user);
  }

  for (const [index, seed] of PENDING_FARMS.entries()) {
    ctx.setClock(1 + index * 2, 10 + index);
    await apply(ctx, password, seed);
  }
  for (const [index, seed] of REJECTED_FARMS.entries()) {
    ctx.setClock(24 + index * 9, 10);
    const { profileId } = await apply(ctx, password, seed);
    ctx.setClock(22 + index * 9, 16);
    await artisans.decide(profileId, moderator.id, 1, { reason: seed.reason });
  }
}

async function createCatalog(ctx: ShowcaseContext, seed: FarmSeed, owner: AuthUser) {
  const products = ctx.app.get(FarmProductService);
  const variants = ctx.app.get(ProductVariantService);
  const trace = ctx.app.get(TraceabilityService);
  const showcase = seed.key === 'nhavuon';
  let position = 0;
  for (const category of seed.categories) {
    const slots = ctx.images.productSlots(category);
    // Vườn nhiều loại lấy hai giống cắt cành và một dạng bó/chậu; vườn chuyên canh lấy nhiều giống hơn.
    const cuts = slots.filter(({ form }) => form === 'cut');
    const crafted = slots.filter(({ form }) => form !== 'cut');
    const chosen =
      seed.key === 'chauhoabachoa'
        ? [...cuts.slice(0, 1), ...crafted]
        : seed.categories.length > 2
          ? [...cuts.slice(0, 2), crafted[position % crafted.length]!]
          : [...cuts.slice(0, 4), ...crafted];
    for (const slot of chosen) {
      const index = position++;
      ctx.setClock(HISTORY_DAYS - 8 - index, 10);
      const formName = {
        cut: '',
        arrangement: ' bó tại vườn',
        pot: ' trồng chậu',
        seedling: ' cây giống',
      }[slot.form];
      const name = `${slot.flower.title}${formName}`.replace(/ minh họa/iu, '');
      const price = referencePrice({
        category,
        form: slot.form,
        bundleSize: slot.form === 'arrangement' ? 20 : null,
        spread: 0.35 + ctx.random(50) / 100,
      });
      const unit = { cut: 'canh', arrangement: 'bo', pot: 'chau', seedling: 'cay' }[slot.form] as
        'canh' | 'bo' | 'chau' | 'cay';
      const retail = slot.form !== 'seedling';
      const product = await products.create(owner, {
        name,
        categoryId: ctx.category(category).id,
        form: slot.form,
        description: `${CARE_NOTES[category]}\n\n${
          {
            cut: 'Cắt từ sáng sớm, phân loại theo chiều dài cành và giữ gốc ẩm tới lúc giao.',
            arrangement: 'Bó bằng hoa cắt trong ngày, gói giấy mộc, có thể ghi thiệp theo yêu cầu.',
            pot: 'Giao nguyên chậu với bộ rễ ổn định, đã có nụ. Đổi chậu khác nếu cây héo trong tuần đầu.',
            seedling: 'Cây con đã ra rễ khỏe trong khay, kèm hướng dẫn trồng cho người mới.',
          }[slot.form]
        }`,
        unit,
        bundleSize: unit === 'bo' ? 20 : null,
        specNote: {
          cut: 'Cành 55–70 cm',
          arrangement: 'Bó 20 cành',
          pot: 'Chậu 20 cm',
          seedling: 'Khay 50 cây',
        }[slot.form],
        referencePrice: price,
        minWholesaleQty: slot.form === 'cut' ? 200 : slot.form === 'seedling' ? 50 : 10,
        seasonMonths: [...SEASONS[category]!],
        featured: index < 4,
        wholesaleEnabled: true,
        retailEnabled: retail,
        retailPrice: retail ? roundTo(price * (unit === 'canh' ? 1.4 : 1.15), 500) : null,
        isSampleBox: showcase && index === 0,
        wholesaleTiers: [
          { minQty: slot.form === 'cut' ? 200 : 10, unitPrice: price },
          { minQty: slot.form === 'cut' ? 1000 : 50, unitPrice: roundTo(price * 0.93, 100) },
        ],
      });
      await ctx.images.replace(PRODUCT_OWNER, product.id, [
        slot.cover,
        ...ctx.images
          .forProduct(category, slot.form, name, index)
          .filter(({ id }) => id !== slot.cover.id)
          .slice(0, 2),
      ]);
      const specs = [
        { sku: 'LOAI-1', label: 'Loại 1, tuyển chọn', factor: 1, stock: 900 },
        { sku: 'LOAI-2', label: 'Loại 2, cắm hằng ngày', factor: 0.86, stock: 1400 },
      ];
      for (const [order, spec] of specs.entries())
        await variants.createVariant(owner, product.id, {
          sku: spec.sku,
          label: spec.label,
          unit,
          bundleSize: unit === 'bo' ? 20 : null,
          wholesalePrice: roundTo(price * spec.factor, 100),
          retailPrice: retail
            ? roundTo(price * spec.factor * (unit === 'canh' ? 1.4 : 1.15), 500)
            : null,
          stockQty: spec.stock,
          position: order,
        });
      if (showcase && index === 0)
        await variants.createVariant(owner, product.id, {
          sku: 'HOP-MAU',
          label: 'Hộp mẫu 10 cành',
          unit: 'hop',
          retailPrice: 65_000,
          wholesalePrice: 60_000,
          stockQty: 120,
          position: 2,
          isSample: true,
        });
      await createBatches(ctx, trace, owner, {
        productId: product.id,
        name,
        category,
        unit,
        index,
        showcase,
      });
      // Vài sản phẩm của vườn chính nằm ở trạng thái khác để màn quản lý có đủ nhãn.
      if (!(showcase && index === 13)) await products.show(owner, product.id);
      if (showcase && index === 14) await products.hide(owner, product.id);
    }
  }
}

async function createBatches(
  ctx: ShowcaseContext,
  trace: TraceabilityService,
  owner: AuthUser,
  input: {
    productId: string;
    name: string;
    category: number;
    unit: 'canh' | 'bo' | 'chau' | 'cay';
    index: number;
    showcase: boolean;
    /** Chỉ lứa đang bán, ảnh ở nửa số mốc: cho sản phẩm của vườn demo cũ chưa có lô nào. */
    currentOnly?: boolean;
  },
) {
  const { index, category, showcase, unit, currentOnly = false } = input;
  // Lứa cũ đã đóng, lứa hiện tại đang bán; vườn chính thêm một lứa đang soạn và một lứa bị thu hồi.
  const plans: { start: number; close: number | null; state?: 'draft' | 'revoked' }[] = [
    { start: 215 + (index % 5) * 12, close: 95 + (index % 5) * 8 },
    { start: 92 + (index % 6) * 6, close: null },
  ];
  if (currentOnly) plans.shift();
  if (showcase && index < 3) plans.push({ start: 26 + index * 4, close: null, state: 'draft' });
  if (showcase && index === 4) plans.push({ start: 140, close: null, state: 'revoked' });
  for (const [order, plan] of plans.entries()) {
    ctx.setClock(plan.start, 8);
    const capacity = unit === 'canh' ? 24_000 : 900;
    const area = `Luống ${String.fromCharCode(65 + (index % 6))}${order + 1}`;
    const batch = await trace.create(owner, {
      productId: input.productId,
      name: `${input.name} lứa ${plan.start > 150 ? 'hè thu' : 'đông xuân'} ${ctx.day(plan.start).slice(0, 4)}`,
      variety: input.name,
      area,
      startDate: ctx.day(plan.start),
      expectedQty: capacity,
      expectedUnit: unit,
      expectedHarvestOn: ctx.day(Math.max(plan.start - 75, -20)),
      story: `Lứa này trồng ở ${area.toLowerCase()}, xuống giống ngày ${ctx
        .day(plan.start)
        .split('-')
        .reverse()
        .join('/')}. Nhà vườn ghi lại từng lần chăm sóc và ngày cắt để người mua đối chiếu.`,
    });
    const steps = plan.state === 'draft' ? 2 : STAGES.length;
    const gap = plan.state === 'draft' ? 9 : 14;
    const notes = STAGE_NOTES[category]!;
    for (let step = 0; step < steps; step++) {
      const ago = Math.max(plan.start - step * gap, 1);
      ctx.setClock(ago, 9 + step);
      const [stage, key] = STAGES[step]!;
      const milestone = await ctx.manager.save(
        ctx.manager.create(Milestone, {
          batchId: batch.id,
          stage,
          doneOn: ctx.day(ago),
          description: notes[Math.min(step, notes.length - 1)]!,
          authorId: owner.id,
        }),
      );
      if (currentOnly && step % 2 === 0) continue;
      const own = `${assetKey(category)}-stage-${key}`;
      const shared = {
        soil: 'stage-soil',
        planting: 'stage-planting',
        care: 'stage-watering',
        buds: 'stage-buds',
        harvest: 'stage-harvest-cuc',
        packing: 'stage-packing',
      }[key];
      await ctx.attach(
        MILESTONE_OWNER,
        milestone.id,
        [ctx.images.optional(own) ? own : shared],
        `${stage}, ${input.name}`,
        'public',
      );
    }
    if (plan.state === 'draft') continue;
    ctx.setClock(Math.max(plan.start - gap * (steps - 1), 1), 17);
    await trace.publish(owner, batch.id);
    if (plan.close !== null)
      ctx.scheduled.push({
        at: new Date(`${ctx.day(plan.close)}T17:00:00+07:00`),
        label: 'đóng lô',
        run: async () => {
          await ctx.manager.update(Batch, batch.id, { harvestedQty: capacity });
          await trace.close(owner, batch.id);
        },
      });
    if (plan.state === 'revoked')
      ctx.scheduled.push({
        at: new Date(`${ctx.day(18)}T11:00:00+07:00`),
        label: 'thu hồi lô',
        run: () =>
          trace.revoke(
            batch.id,
            ctx.operator('moderator').id,
            'Ảnh nhật ký không khớp ngày thu hoạch, chờ nhà vườn bổ sung.',
          ),
      });
  }
}

/** Sản phẩm đang bán của các vườn demo cũ mà chưa có lô công khai: ghi lứa hiện tại để khách quét được mã. */
export async function createMissingBatches(ctx: ShowcaseContext): Promise<void> {
  const trace = ctx.app.get(TraceabilityService);
  const rows: { id: string; name: string; categoryId: string; unit: string; artisanId: string }[] =
    await ctx.db.query(
      `SELECT p.id, p.name, p."categoryId", p.unit, p."artisanId" FROM products p
      WHERE p.status = 'visible' AND p."artisanId" = ANY($1::uuid[])
        AND NOT EXISTS (SELECT 1 FROM batches b WHERE b."productId" = p.id AND b.status = 'published')
      ORDER BY p.slug`,
      [ctx.farms.map(({ profile }) => profile.id)],
    );
  for (const [index, row] of rows.entries())
    await createBatches(ctx, trace, ctx.farmById(row.artisanId).user, {
      productId: row.id,
      name: row.name,
      category: ctx.categoryIndex(row.categoryId),
      unit: row.unit as 'canh' | 'bo' | 'chau' | 'cay',
      index: 5 + index,
      showcase: false,
      currentOnly: true,
    });
}

/** Nhân viên vườn, yêu cầu sửa hồ sơ và tùy chọn thu hộ cho các vườn demo. */
export async function createFarmOperations(ctx: ShowcaseContext, password: string): Promise<void> {
  const artisans = ctx.app.get(ArtisansService);
  const auth = ctx.app.get(AuthService);
  const main = ctx.farm('vuon-hoa-nha-phuc');
  for (const [index, seed] of SHOWCASE_STAFF.entries()) {
    ctx.setClock(180 - index * 50, 9);
    await ctx.db.transaction((manager) =>
      auth.createAccount(manager, {
        email: `${seed.key}${DEMO_DOMAIN}`,
        fullName: seed.name,
        phone: `090000097${index}`,
        password,
        role: 'member',
        status: 'active',
      }),
    );
    const staff = await artisans.addStaff(main.user, {
      email: `${seed.key}${DEMO_DOMAIN}`,
      title: seed.title,
    });
    if (index === 2) {
      ctx.setClock(12, 17);
      await artisans.revokeStaff(main.user, staff.id);
    }
  }
  // Mười vườn nhận thu hộ, còn lại chỉ nhận trả trước, để giỏ hàng có cả hai trường hợp.
  for (const [index, farm] of ctx.farms.entries())
    if (index % 3 !== 2 && !farm.profile.codEnabled)
      await ctx.app.get(RetailService).codPreference(farm.user, true);

  const moderator = ctx.operator('moderator');
  const others = ctx.farms.filter(({ profile }) => profile.id !== main.profile.id);
  const targets = [
    main,
    others[0]!,
    ctx.farm('hong-leo-nha-quan'),
    others[1]!,
    ctx.farm('chau-hoa-bac-hoa'),
    main,
    others[2]!,
  ];
  // Mỗi vườn chỉ có một yêu cầu chờ tại một thời điểm: xử lý các yêu cầu đã quyết trước.
  const ordered = CHANGE_REQUESTS.map((change, index) => ({
    change,
    farm: targets[index]!,
    index,
  })).sort(
    (a, b) => Number(a.change.decision === 'pending') - Number(b.change.decision === 'pending'),
  );
  for (const { change, farm, index } of ordered) {
    const pending = change.decision === 'pending';
    ctx.setClock(pending ? 1 + index : 20 + index * 6, 10);
    const created = await ctx.manager.save(
      ctx.manager.create(FarmChangeRequest, {
        artisanId: farm.profile.id,
        submittedById: farm.user.id,
        payloadJson: { ...change.patch },
        status: 'pending',
        version: 1,
      }),
    );
    if (pending) continue;
    ctx.setClock(18 + index * 6, 15);
    await artisans.decideChangeRequest(
      created.id,
      moderator.id,
      1,
      change.decision === 'approved' ? { approve: true } : { reason: change.reason },
    );
  }
}

/** Tài khoản và vườn demo có từ trước phải ra đời trước giao dịch đầu tiên của lịch sử. */
export async function backdateExistingDemo(ctx: ShowcaseContext): Promise<void> {
  const born = new Date(ctx.now.getTime() - (HISTORY_DAYS + 12) * 86_400_000);
  await ctx.db.query(
    `UPDATE accounts SET "createdAt" = $1::timestamptz + (random() * interval '8 days'), "updatedAt" = "updatedAt"
      WHERE email LIKE $2 AND "createdAt" > $1 AND ("role" <> 'member' OR id IN (SELECT "accountId" FROM artisan_profiles WHERE status = 'active')
        OR email LIKE 'khachmua%')`,
    [born, `%${DEMO_DOMAIN}`],
  );
  await ctx.db.query(
    `UPDATE artisan_profiles f SET "createdAt" = a."createdAt" + interval '1 day', "reviewedAt" = a."createdAt" + interval '2 days'
      FROM accounts a WHERE a.id = f."accountId" AND a.email LIKE $1 AND f.status = 'active'`,
    [`%${DEMO_DOMAIN}`],
  );
}

export async function assertBase(ctx: ShowcaseContext): Promise<void> {
  if (await ctx.manager.existsBy(Account, { email: `${SHOWCASE_BUYER.key}${DEMO_DOMAIN}` }))
    throw new Error(
      'Tài khoản trình diễn đã tồn tại nhưng thiếu dấu hoàn tất. Khôi phục CSDL rồi chạy lại.',
    );
}
