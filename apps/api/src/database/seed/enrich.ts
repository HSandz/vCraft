import type { INestApplication } from '@nestjs/common';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { addDays, vnDate } from '../../common/dates.js';
import { Account } from '../../modules/auth/account.entity.js';
import { AuthService } from '../../modules/auth/auth.service.js';
import { ArtisanProfile } from '../../modules/artisans/artisan-profile.entity.js';
import { ArtisansService } from '../../modules/artisans/artisans.service.js';
import { slugify } from '../../modules/artisans/profile-rules.js';
import { FlowerCategory, Product } from '../../modules/catalog/catalog.entities.js';
import type { ProductForm } from '../../modules/catalog/catalog.entities.js';
import { NewsPost } from '../../modules/community/news.entity.js';
import { Batch, Milestone } from '../../modules/traceability/traceability.entities.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { CATEGORY_NAMES } from './base.js';
import { ARTISANS } from './content.js';
import {
  CARE_NOTES,
  EXTRA_ARTISANS,
  EXTRA_NEWS,
  SEASONS,
  STAGE_NOTES,
  GARDEN_QUOTES,
} from './enrichment-content.js';
import { DemoImages } from './generated-assets.js';
import { enrichTransactions } from './enrichment-transactions.js';

const MARKER = 'demo-sunburst-v1';
const CONTENT_MARKER = 'demo-redesign-content-v2';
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
  5: ['stage-harvest-cuc'],
  6: ['stage-sorting', 'stage-packing'],
};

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
  const now = new Date();
  const today = vnDate(now);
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
  const enrichmentSlugs = new Set(
    EXTRA_ARTISANS.flatMap((seed) =>
      Array.from({ length: 24 }, (_, n) => `demo-${seed.key}-${String(n + 1).padStart(2, '0')}`),
    ),
  );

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
    const flowers = images.forCategory(seed.main, 'flower');
    const forms: ProductForm[] = ['cut', 'cut', 'arrangement', 'pot', 'cut', 'seedling'];
    for (let n = 0; n < 24; n++) {
      const form = forms[n % forms.length]!;
      const flower = flowers[form === 'cut' ? n % flowers.length : 0]!;
      const formName = {
        cut: 'cắt cành',
        arrangement: 'bó tại vườn',
        pot: 'chậu',
        seedling: 'cây giống',
      }[form];
      const name = `${flower.title} ${formName} đợt ${Math.floor(n / forms.length) + 1}`;
      const slug = `demo-${seed.key}-${String(n + 1).padStart(2, '0')}`;
      if (await products.existsBy({ slug })) continue;
      await products.save(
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
          seasonMonths: SEASONS[seed.main]!,
          status: n === 23 ? 'draft' : n === 22 ? 'hidden' : 'visible',
          featured: n === 0,
        }),
      );
    }
    log(`Đã bảo đảm hồ sơ và 24 sản phẩm: ${seed.name}`);
  }

  // Rải ngày tạo giả lập để "hoa mới" không dồn cả trang vào hộ được nạp cuối.
  const displayOrderKey = 'demo-product-order-v1';
  if (!(await metadata.existsBy({ key: displayOrderKey }))) {
    for (const [index, seed] of EXTRA_ARTISANS.entries()) {
      for (let n = 0; n < 24; n++) {
        await products.update(
          { slug: `demo-${seed.key}-${String(n + 1).padStart(2, '0')}` },
          { createdAt: new Date(now.getTime() - n * 3_600_000 - index * 60_000) },
        );
      }
    }
    await metadata.save({ key: displayOrderKey, value: '1' });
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
      if (profile.visitSchedule?.some((day) => day?.open === '00:00' || day?.close === '23:59')) {
        profile.visitSchedule = Array.from({ length: 7 }, (_, day) =>
          day === 0 && cat % 2 === 0 ? null : { open: '07:00', close: '17:30' },
        );
      }
      const seedStory =
        EXTRA_ARTISANS.find((a) => a.name === profile.name)?.story ??
        ARTISANS.find((a) => a.name === profile.name)?.story;
      if (seedStory && profile.story === seedStory)
        profile.story = `${GARDEN_QUOTES[cat]}\n\n${seedStory}`;
      await profiles.save(profile);
    }
    await images.replace('artisan-garden', profile.id, [
      images.forCategory(cat, 'garden')[0]!,
      images.forCategory(cat, 'flower')[0]!,
    ]);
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

  let completedProducts = 0;
  const demoProducts = await products.findBy({ artisanId: In(demoProfiles.map((p) => p.id)) });
  const demoProductIds = new Set<string>();
  for (const [index, product] of demoProducts.entries()) {
    // Sản phẩm người dùng tạo trong cùng tài khoản demo vẫn được giữ nguyên.
    const owner = demoProfiles.find((profile) => profile.id === product.artisanId)!;
    const seedSuffix = `-${slugify(owner.name).slice(0, 14)}-`;
    const seeded =
      enrichmentSlugs.has(product.slug) ||
      (product.slug.includes(seedSuffix) && /^\d+$/.test(product.slug.split(seedSuffix).at(-1)!)) ||
      product.slug === 'cuc-pha-le-vang-cat-canh-vuon-cuc-ong-lam';
    if (!seeded) continue;
    demoProductIds.add(product.id);
    const cat = categoryIndex.get(product.categoryId);
    if (cat === undefined) continue;
    if (firstRun && !enrichmentSlugs.has(product.slug)) {
      product.name = product.name
        .replace('Hồng đỏ Ecuador', 'Hồng đỏ')
        .replace('Cúc Đà Lạt cam', 'Cúc cam')
        .replace('Ly Tiber trắng', 'Ly Siberia trắng')
        .replace(/Ly Siberia(?! trắng)/, 'Ly Siberia trắng')
        .replace('Cúc họa mi vàng', 'Cúc họa mi cành dài')
        .replace('Cúc họa mi kép', 'Cúc họa mi nở rộ')
        .replace('Cúc họa mi xanh lá', 'Cúc họa mi đầu mùa');
      if (product.form !== 'cut') {
        const title = images.forCategory(cat, 'flower')[0]!.title;
        product.name = `${title} ${product.form === 'pot' ? 'chậu' : product.form === 'seedling' ? 'cây giống' : 'bó tại vườn'} · mẫu ${index + 1}`;
        if (product.form === 'arrangement') {
          product.unit = 'bo';
          product.bundleSize = 20;
        }
      }
      product.description = `${product.name} được giới thiệu trong bộ dữ liệu demo vBloom. ${CARE_NOTES[cat]}\n\n${product.form === 'seedling' ? 'Ảnh cây giống là cây non chưa có hoa. ' : ''}Giá là giá tham khảo; cần gửi yêu cầu báo giá để thống nhất giống, quy cách và ngày giao. Ảnh minh họa AI Sunburst, không phải chứng từ canh tác thực tế.`;
      await products.save(product);
    }
    if (updateContent) {
      const oldBatch = await batches.findOne({
        where: { productId: product.id },
        order: { startDate: 'ASC' },
      });
      const normalizesDates =
        firstRun &&
        oldBatch &&
        !(await milestones.existsBy({ batchId: oldBatch.id, authorId: Not(IsNull()) }));
      const month = (
        normalizesDates ? addDays(today, -12) : (oldBatch?.expectedHarvestOn ?? addDays(today, -12))
      )
        .slice(0, 7)
        .split('-')
        .reverse()
        .join('/');
      product.name =
        `${product.name.replace(/(?: · mẫu \d+| đợt \d+| lứa tháng \d{2}\/\d{4})$/u, '')} lứa tháng ${month}`.slice(
          0,
          200,
        );
      product.description = `${CARE_NOTES[cat]}\n\n${product.form === 'seedling' ? 'Cây con trong bầu hoặc khay, chưa có hoa; cần tiếp tục chăm sóc sau khi nhận.' : product.form === 'pot' ? 'Giao nguyên cây và chậu; quy cách xác nhận trong chào giá.' : 'Quy cách, số cành và thời gian giao được thống nhất trong chào giá.'}`;
      await products.save(product);
    }
    await images.replace(
      'product',
      product.id,
      images.forProduct(cat, product.form, product.name, index),
    );
    completedProducts++;
    if (product.status !== 'draft' && !(await batches.existsBy({ productId: product.id }))) {
      const code = `TT-DEMO-${product.slug.replace('demo-', '').slice(0, 7).toUpperCase()}-${String(index + 1).padStart(4, '0')}`;
      await batches.save(
        batches.create({
          code,
          productId: product.id,
          artisanId: product.artisanId,
          name: product.name.slice(0, 120),
          variety: product.name.split(' · ')[0],
          area: `Khu trồng minh họa ${(index % 8) + 1}`,
          startDate: addDays(today, -85),
          expectedHarvestOn: addDays(today, -5),
          expectedQty: 1500 + (index % 7) * 500,
          expectedUnit: product.unit,
          story: `Lứa minh họa của ${demoProfiles.find((p) => p.id === product.artisanId)!.name}. ${CARE_NOTES[cat]} Nhật ký và ảnh do nhóm tạo để trình diễn, không phải dữ liệu truy xuất canh tác thật.`,
          status: 'published',
          publishedAt: now,
          contentUpdatedAt: now,
        }),
      );
    }
  }
  log(`Đã bổ sung ảnh đúng loại/dạng cho ${completedProducts} sản phẩm demo`);

  const productMap = new Map(demoProducts.map((product) => [product.id, product]));
  const demoBatches = (await batches.findBy({ productId: In([...demoProductIds]) })).filter(
    (batch) =>
      batch.code.startsWith('TT-DEMO-') ||
      GARDEN_QUOTES.some((quote) => batch.story?.startsWith(quote)) ||
      batch.story?.startsWith('Lứa hoa được trồng từ ngày ') ||
      batch.story?.startsWith('Lứa hoa "') ||
      batch.name === 'Lứa cúc xuân (đang soạn)',
  );
  for (const batch of demoBatches) {
    const product = productMap.get(batch.productId)!;
    const cat = categoryIndex.get(product.categoryId)!;
    const flower = images.forProduct(cat, 'cut', product.name)[0]!;
    const existing = await milestones.findBy({ batchId: batch.id });
    const cycleStart = addDays(today, -85);
    const seededOnly = existing.every((m) => m.authorId === null);
    if (seededOnly && firstRun) {
      batch.startDate = cycleStart;
      batch.expectedHarvestOn = addDays(cycleStart, 73);
      batch.contentUpdatedAt = now;
      await batches.save(batch);
    }
    const hasSpeciesStages = cat !== 10 || flower.title === 'Hướng dương';
    if (updateContent && existing.every((m) => m.authorId === null)) {
      const month = (batch.expectedHarvestOn ?? batch.startDate)
        .slice(0, 7)
        .split('-')
        .reverse()
        .join('/');
      batch.name = `${flower.title} lứa tháng ${month}`.slice(0, 120);
      batch.story = `${GARDEN_QUOTES[cat]}\n\nLứa ${flower.title.toLocaleLowerCase('vi')} bắt đầu ngày ${batch.startDate}, dự kiến thu ${batch.expectedHarvestOn ?? 'chưa xác định'}, được chăm tại ${demoProfiles.find((p) => p.id === batch.artisanId)!.name}. ${CARE_NOTES[cat]}`;
      await batches.save(batch);
    }
    const phase =
      cat === 0
        ? ['Thắp đèn và kiểm tra nụ', 'stage-lights']
        : cat === 2
          ? ['Theo dõi nụ và đỡ cành', 'stage-lily-buds']
          : [
              'Kiểm tra lá và cành',
              (hasSpeciesStages
                ? images.optional(`${CATEGORY_KEYS[cat]}-stage-buds`)?.id
                : flower.id) ?? images.forCategory(cat, 'seedling')[0]!.id,
            ];
    const seedling = !hasSpeciesStages ? 'stage-soil' : images.forCategory(cat, 'seedling')[0]!.id;
    const nursery = product.form === 'seedling';
    const potted = product.form === 'pot';
    const stages = [
      ['Làm đất, lên luống', 'stage-soil', 0],
      ['Xuống giống', seedling, 3],
      ['Tưới, làm cỏ và chăm sóc', cat === 0 ? 'stage-watering' : seedling, 18],
      [nursery ? 'Theo dõi rễ và lá non' : phase[0]!, nursery ? seedling : phase[1]!, 40],
      [nursery ? 'Chọn cây con khỏe' : 'Theo dõi độ nở', nursery ? seedling : flower.id, 65],
      [
        nursery ? 'Tách bầu cây giống' : potted ? 'Kiểm tra nguyên chậu' : 'Thu hoạch (cắt cành)',
        nursery
          ? seedling
          : potted
            ? images.forCategory(cat, 'pot')[0]!.id
            : ((hasSpeciesStages
                ? images.optional(`${CATEGORY_KEYS[cat]}-stage-harvest`)?.id
                : flower.id) ?? flower.id),
        73,
      ],
      [
        nursery
          ? 'Xếp khay cây giống'
          : potted
            ? 'Chuẩn bị chậu xuất vườn'
            : 'Phân loại, bó, đóng gói',
        nursery
          ? seedling
          : potted
            ? images.forCategory(cat, 'pot')[0]!.id
            : images.forCategory(cat, 'arrangement')[0]!.id,
        78,
      ],
    ] as const;
    // Bổ sung công đoạn còn thiếu, giữ UUID/lệnh do người dùng ghi. Ngày mới không nằm tương lai.
    if (batch.status !== 'draft') {
      for (const [step, [stage, imageId, offset]] of stages.entries()) {
        const requestKey = `${MARKER}-${step}`;
        let milestone = existing.find(
          (m) => m.requestKey === requestKey || (m.authorId === null && m.stage === stage),
        );
        if (!milestone) {
          milestone = await milestones.save(
            milestones.create({
              batchId: batch.id,
              stage,
              doneOn: seededOnly
                ? addDays(cycleStart, offset)
                : addDays(batch.startDate, Math.min(offset, 14)),
              description: STAGE_NOTES[cat]![step]!,
              requestKey,
              authorId: null,
            }),
          );
          existing.push(milestone);
        } else if (firstRun && seededOnly) {
          milestone.doneOn = addDays(cycleStart, offset);
          await milestones.save(milestone);
        }
        if (milestone.authorId === null) {
          if (updateContent) {
            milestone.description =
              nursery && step >= 3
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
            await milestones.save(milestone);
          }
          let supporting: string[] = [];
          if (!nursery && !potted) {
            if (cat === 0) supporting = CUC_SUPPORTING[step] ?? [];
            else if (step === 5 && cat === 1) supporting = ['stage-harvest-hong'];
            else if (step === 5 && cat === 2) supporting = ['stage-harvest-ly'];
          }
          await images.replace('milestone', milestone.id, [
            images.byId(imageId),
            ...supporting.map((id) => images.byId(id)),
          ]);
        }
      }
    }
    const canonicalStages = new Set<string>(stages.map(([stage]) => stage));
    for (const milestone of existing.filter(
      (m) =>
        m.authorId === null && !m.requestKey?.startsWith(MARKER) && !canonicalStages.has(m.stage),
    )) {
      const normalized = milestone.stage.toLocaleLowerCase('vi');
      const image = /làm đất/.test(normalized)
        ? 'stage-soil'
        : /xuống giống/.test(normalized)
          ? images.forCategory(cat, 'seedling')[0]!.id
          : /thắp đèn/.test(normalized)
            ? cat === 0
              ? 'stage-lights'
              : 'stage-inspection'
            : /thu hoạch/.test(normalized)
              ? flower.id
              : /đóng gói|phân loại/.test(normalized)
                ? images.forCategory(cat, 'arrangement')[0]!.id
                : seedling;
      if (updateContent) {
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
        milestone.description = STAGE_NOTES[cat]![step]!;
        await milestones.save(milestone);
      }
      await images.replace('milestone', milestone.id, [images.byId(image)]);
    }
  }
  log(`Đã bổ sung nhật ký và ảnh công đoạn cho ${demoBatches.length} lô; giữ nguyên mã QR`);

  const news = database.getRepository(NewsPost);
  const admin = await accounts.findOneByOrFail({ role: 'admin' });
  for (const [index, [title, category, scope, imageId, body]] of EXTRA_NEWS.entries()) {
    const slug = `demo-${slugify(title)}`;
    let post = await news.findOneBy({ slug });
    if (!post) {
      post = await news.save(
        news.create({
          slug,
          title,
          category,
          scope,
          body: `Nội dung minh họa cho dữ liệu demo vBloom; không phải thông báo đang có hiệu lực.\n\n${body}`,
          status: 'published',
          pinned: index === 0,
          publishedAt: new Date(now.getTime() - index * 3_600_000),
          authorId: admin.id,
        }),
      );
    }
    await images.replace('news', post.id, [images.byId(imageId)]);
  }
  // Bù ảnh cho sáu tin gốc, không đụng bài người dùng tự tạo.
  const originalNewsPhotos = [
    ['lich-cup-dien-khu-vuc-thon-thuong-tuan-toi', 'stage-lights'],
    ['gia-giong-va-phan-bon-thang-nay', 'stage-feeding'],
    ['chinh-sach-ho-tro-nha-luoi-cho-ho-trong-hoa', 'scene-net-house'],
    ['canh-bao-sau-benh-tren-cuc-mua-lanh', 'stage-inspection'],
    ['cho-hoa-dem-tay-tuu-mo-them-khung-gio-cuoi-tuan', 'scene-night-market'],
    ['lich-cup-dien-da-ket-thuc-tuan-truoc', 'stage-watering'],
  ];
  for (const [slug, imageId] of originalNewsPhotos) {
    const post = await news.findOneBy({ slug });
    if (post) await images.replace('news', post.id, [images.byId(imageId!)]);
  }
  await enrichTransactions(app);
  await metadata.save({ key: CONTENT_MARKER, value: '1' });
  await metadata.save({
    key: MARKER,
    value: `${images.assets.length} seed images; 6 gardens; 144 products; 20 news; 12 requests`,
  });
  log('Đã hoàn tất demo Sunburst. Chạy lại giữ UUID ảnh và không nhân đôi dữ liệu.');
}
