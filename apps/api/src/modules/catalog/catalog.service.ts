import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { publicProductPhotos } from './product-photos.js';
import { getRetailOffers, retailVariant, sampleVariant } from './retail-offer.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, EntityManager, Repository, SelectQueryBuilder } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { escapeLike } from '../../common/dto.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { addDays, vnDate } from '../../common/dates.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { activeFarmSql, resolveFarmProfile } from '../artisans/farm-access.js';
import { slugify } from '../artisans/profile-rules.js';
import { MediaService } from '../media/media.service.js';
import type { MediaView } from '../media/media.service.js';
import { visitStatus } from '../village-map/visit-status.js';
import { Batch, Milestone } from '../traceability/traceability.entities.js';
import { NewsPost } from '../community/news.entity.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { EMPTY_FARM_METRICS, FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { FarmMetrics, Review } from '../reviews/review.entities.js';
import { normalizeVisitDate, vnSlotTimestamp } from '../tourism/tourism-rules.js';
import { FlowerCategory, Product, ProductVariant } from './catalog.entities.js';
import type { ProductDto, ProductVariantDto } from './catalog.dto.js';
import { normalizeWholesaleTiers } from './catalog-rules.js';

export const PRODUCT_OWNER = 'product';
export const PUBLIC_BATCH_STATUSES = ['published', 'closed'];

@Injectable()
export class CatalogService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(ProductVariant) private readonly variants: Repository<ProductVariant>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Batch) private readonly batches: Repository<Batch>,
    @InjectRepository(NewsPost) private readonly news: Repository<NewsPost>,
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    private readonly media: MediaService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {
    this.media.register({
      type: PRODUCT_OWNER,
      maxImages: 10,
      visibility: 'public',
      assertManage: async (user, ownerId) => {
        if (user.role !== 'member' || user.farm?.status !== 'active') throw forbidden();
        await this.ownProduct(user, ownerId);
      },
      beforeRemove: async (ownerId, remaining) => {
        const product = await this.products.findOneBy({ id: ownerId });
        if (product?.status === 'visible' && remaining < 1) {
          throw invalid({ images: ['Sản phẩm đang hiển thị cần giữ ít nhất 1 ảnh.'] });
        }
      },
    });
  }

  // ---------- phân loại hoa ----------

  async listCategories() {
    const [categories, counts] = await Promise.all([
      this.categories.find({ order: { position: 'ASC', name: 'ASC' } }),
      this.visibleProductsQuery()
        .select('p.categoryId', 'categoryId')
        .addSelect('COUNT(*)', 'count')
        .groupBy('p.categoryId')
        .getRawMany<{ categoryId: string; count: string }>(),
    ]);
    return categories.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      productCount: Number(counts.find((x) => x.categoryId === c.id)?.count ?? 0),
    }));
  }

  async createCategory(name: string) {
    const base = slugify(name);
    if (!base) throw invalid({ name: ['Tên phân loại không hợp lệ.'] });
    let slug = base;
    for (let n = 2; await this.categories.existsBy({ slug }); n++) slug = `${base}-${n}`;
    const position = (await this.categories.count()) + 1;
    return this.categories.save(this.categories.create({ name, slug, position }));
  }

  async renameCategory(id: string, name: string) {
    const category = await this.categories.findOneBy({ id });
    if (!category) throw notFound('Không tìm thấy phân loại.');
    category.name = name;
    return this.categories.save(category);
  }

  /** QT-SP-10: không xóa phân loại đang được dùng bởi sản phẩm, nhà vườn hoặc yêu cầu báo giá. */
  async deleteCategory(id: string): Promise<void> {
    const category = await this.categories.findOneBy({ id });
    if (!category) throw notFound('Không tìm thấy phân loại.');
    const [products, profiles, requests] = await Promise.all([
      this.products.countBy({ categoryId: id }),
      this.profiles.countBy({ mainCategoryId: id }),
      this.requests.countBy({ categoryId: id }),
    ]);
    if (products + profiles + requests > 0) {
      throw conflict(
        'Phân loại đang được sử dụng nên không xóa được. Bạn có thể đổi tên.',
        'CATEGORY_IN_USE',
      );
    }
    await this.categories.delete({ id });
  }

  // ---------- truy vấn công khai ----------

  /** Sản phẩm Đang hiển thị của nhà vườn Hoạt động có hồ sơ công khai (QT-SP-03). */
  private visibleProductsQuery(): SelectQueryBuilder<Product> {
    return this.products
      .createQueryBuilder('p')
      .innerJoin(ArtisanProfile, 'ap', 'ap.id = p.artisanId')
      .innerJoin(Account, 'ac', 'ac.id = ap.accountId')
      .where("p.status = 'visible'")
      .andWhere(activeFarmSql('ap', 'ac'))
      .andWhere('ap.publicReady = :ready', { ready: true });
  }

  private async toListItems(rows: Product[], sample = false) {
    if (rows.length === 0) return [];
    const productIds = rows.map((r) => r.id);
    const artisanIds = [...new Set(rows.map((r) => r.artisanId))];
    const [images, profiles, categories, metricsMap, variantCounts, batchRows] = await Promise.all([
      this.media.forOwners(PRODUCT_OWNER, productIds, publicProductPhotos),
      this.profiles.findBy({ id: In(artisanIds) }),
      this.categories.findBy({ id: In([...new Set(rows.map((r) => r.categoryId))]) }),
      this.farmMetrics.forArtisans(artisanIds),
      getRetailOffers(this.products, productIds, sample),
      this.batches.find({
        select: { productId: true },
        where: { productId: In(productIds), status: In(PUBLIC_BATCH_STATUSES) },
      }),
    ]);
    const variantMap = new Map(variantCounts.map((v) => [v.productId, v]));
    const batchProductIds = new Set(batchRows.map((b) => b.productId));
    return rows.map((p) => {
      const artisan = profiles.find((x) => x.id === p.artisanId);
      const category = categories.find((x) => x.id === p.categoryId);
      const metrics = artisan
        ? (metricsMap.get(artisan.id) ?? EMPTY_FARM_METRICS)
        : EMPTY_FARM_METRICS;
      const productImages = images.get(p.id) ?? [];
      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        form: p.form,
        unit: p.unit,
        referencePrice: p.referencePrice,
        priceUpdatedAt: p.priceUpdatedAt.toISOString(),
        featured: p.featured,
        wholesaleEnabled: p.wholesaleEnabled,
        retailEnabled: p.retailEnabled,
        retailPrice: p.retailPrice,
        isSampleBox: p.isSampleBox,
        totalSold: p.totalSold,
        variantCount: variantMap.get(p.id)?.count ?? 0,
        retailOffer: variantMap.get(p.id)?.offer ?? null,
        hasBatch: batchProductIds.has(p.id),
        // QT-ANH-04: danh sách chỉ nhận ảnh thu nhỏ; giao diện không dùng bản lớn ở đây.
        cover: productImages[0] ?? null,
        hoverCover: productImages[1] ?? null,
        artisan: artisan
          ? {
              slug: artisan.slug,
              name: artisan.name,
              averageRating: metrics.averageRating,
              reviewCount: metrics.reviewCount,
            }
          : null,
        category: category ? { slug: category.slug, name: category.name } : null,
      };
    });
  }

  async listPublic(query: {
    q?: string;
    category?: string;
    artisan?: string;
    form?: string;
    channel?: 'wholesale' | 'retail' | 'sample';
    minRating?: number;
    inStockOnly?: boolean;
    month?: number;
    harvest?: 'growing' | 'harvest-soon';
    sort?: string;
    page: number;
    pageSize: number;
  }) {
    const qb = this.visibleProductsQuery();
    if (query.q) {
      qb.andWhere(this.dialect.accentInsensitiveLike('p.name', 'q'), {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    if (query.category) {
      qb.innerJoin(FlowerCategory, 'fc', 'fc.id = p.categoryId').andWhere('fc.slug = :cat', {
        cat: query.category,
      });
    }
    if (query.artisan) qb.andWhere('ap.slug = :artisan', { artisan: query.artisan });
    if (query.form) qb.andWhere('p.form = :form', { form: query.form });
    if (query.channel === 'wholesale') qb.andWhere('p.wholesaleEnabled = true');
    const retail = query.channel === 'retail' || query.channel === 'sample';
    if (retail) {
      qb.innerJoin(
        ProductVariant,
        'offer',
        `offer.id = (${query.channel === 'sample' ? sampleVariant : retailVariant})`,
      );
      qb.andWhere(query.channel === 'sample' ? 'p.isSampleBox = true' : 'p.retailEnabled = true');
    }

    if (query.minRating || query.sort === 'top_rated') {
      qb.leftJoin(FarmMetrics, 'fm', 'fm.artisanId = ap.id');
    }
    if (query.minRating) {
      qb.andWhere('fm.reviewCount > 0 AND fm.averageRating >= :minRating', {
        minRating: query.minRating,
      });
    }
    if (query.inStockOnly) {
      qb.andWhere(
        `(
          EXISTS (
            SELECT 1 FROM product_variants pv
            WHERE pv."productId" = p.id AND pv."isActive" = true AND pv."stockQty" > 0
          )
          OR EXISTS (
            SELECT 1 FROM batches b_stock
            WHERE b_stock."productId" = p.id
              AND b_stock."artisanId" = ap.id
              AND b_stock.status = 'published'
              AND (
                COALESCE(b_stock."harvestedQty", b_stock."expectedQty") IS NULL
                OR COALESCE(b_stock."harvestedQty", b_stock."expectedQty") - b_stock."reservedQty" > 0
              )
          )
        )`,
      );
    }
    if (query.month) {
      qb.andWhere('CAST(p.seasonMonths AS jsonb) @> jsonb_build_array(CAST(:month AS integer))', {
        month: query.month,
      });
    }
    if (query.harvest) {
      const today = vnDate(this.clock.now());
      const harvestDates =
        query.harvest === 'growing'
          ? 'b.expectedHarvestOn > :soon'
          : 'b.expectedHarvestOn BETWEEN :today AND :soon';
      const batches = qb
        .subQuery()
        .select('1')
        .from(Batch, 'b')
        .where('b.productId = p.id AND b.artisanId = ap.id')
        .andWhere("b.status = 'published' AND b.startDate <= :today")
        .andWhere(harvestDates);
      qb.andWhere(`EXISTS ${batches.getQuery()}`, { today, soon: addDays(today, 14) });
    }
    if (query.sort === 'price_asc' || query.sort === 'price_desc') {
      const mixed = !query.channel;
      if (mixed) qb.leftJoin(ProductVariant, 'offer', `offer.id = (${retailVariant})`);
      if (retail || mixed)
        qb.addSelect(
          'CASE WHEN offer.id IS NULL THEN p.referencePrice ELSE COALESCE(offer.retailPrice, p.retailPrice) END',
          'offer_price',
        );
      qb.orderBy(
        retail || mixed ? 'offer_price' : 'p.referencePrice',
        query.sort === 'price_asc' ? 'ASC' : 'DESC',
      );
    } else if (query.sort === 'best_selling') {
      qb.orderBy('p.totalSold', 'DESC').addOrderBy('p.createdAt', 'DESC');
    } else if (query.sort === 'top_rated') {
      qb.addSelect('fm.averageRating')
        .addSelect('fm.reviewCount')
        .orderBy('fm.averageRating', 'DESC', 'NULLS LAST')
        .addOrderBy('fm.reviewCount', 'DESC', 'NULLS LAST')
        .addOrderBy('p.createdAt', 'DESC');
    } else qb.orderBy('p.createdAt', 'DESC');
    qb.addOrderBy('p.id', 'ASC');
    const [rows, total] = await qb
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return {
      total,
      page: query.page,
      pageSize: query.pageSize,
      items: (await this.toListItems(rows, query.channel === 'sample')).map((item, index) => ({
        ...item,
        seasonMonths: rows[index].seasonMonths ?? [],
      })),
    };
  }

  private variantView(v: ProductVariant) {
    return {
      id: v.id,
      sku: v.sku,
      label: v.label,
      unit: v.unit,
      bundleSize: v.bundleSize,
      wholesalePrice: v.wholesalePrice,
      retailPrice: v.retailPrice,
      stockQty: v.stockQty,
      isSample: v.isSample,
      isActive: v.isActive,
      position: v.position,
    };
  }

  async detailPublic(slug: string) {
    const product = await this.visibleProductsQuery().andWhere('p.slug = :slug', { slug }).getOne();
    if (!product) throw notFound('Không tìm thấy sản phẩm.', 'PRODUCT_NOT_FOUND');
    const [item] = await this.toListItems([product]);
    const [images, artisan, batches, variants, metricsMap] = await Promise.all([
      this.media.forOwners(PRODUCT_OWNER, [product.id], publicProductPhotos),
      this.profiles.findOneByOrFail({ id: product.artisanId }),
      this.batches.find({
        where: { productId: product.id, status: In(PUBLIC_BATCH_STATUSES) },
        order: { publishedAt: 'DESC' },
      }),
      this.variants.find({
        where: { productId: product.id, isActive: true },
        order: { position: 'ASC', createdAt: 'ASC' },
      }),
      this.farmMetrics.forArtisans([product.artisanId]),
    ]);
    const avatar =
      (await this.media.forOwners('artisan-avatar', [artisan.id])).get(artisan.id)?.[0] ?? null;
    const metrics = metricsMap.get(artisan.id) ?? EMPTY_FARM_METRICS;
    return {
      ...item,
      description: product.description,
      bundleSize: product.bundleSize,
      specNote: product.specNote,
      minWholesaleQty: product.minWholesaleQty,
      wholesaleTiers: product.wholesaleTiers ?? [],
      seasonMonths: product.seasonMonths ?? [],
      images: images.get(product.id) ?? [],
      variants: variants.map((v) => this.variantView(v)),
      artisan: {
        slug: artisan.slug,
        name: artisan.name,
        address: artisan.address,
        avatar,
        visit: visitStatus(artisan, this.clock.now()),
        metrics,
      },
      batches: batches.map((b) => ({
        code: b.code,
        name: b.name,
        status: b.status,
        startDate: b.startDate,
        publishedAt: b.publishedAt?.toISOString() ?? null,
      })),
    };
  }

  /**
   * TK-10, TK-28: ba lứa nổi bật là cắt cành hoặc bó đã công bố, khác sản phẩm và nhà vườn. Chỉ lấy lứa
   * đã bắt đầu và còn đang lớn, sắp thu (hoặc chưa có ngày thu), hoặc đã thu trong 30 ngày gần nhất.
   */
  private async homeBatches(seasonProductIds: string[], now: Date): Promise<Batch[]> {
    const today = vnDate(now);
    const oldest = addDays(today, -30);
    const candidates = await this.batches
      .createQueryBuilder('b')
      .innerJoin(Product, 'pr', 'pr.id = b.productId')
      .innerJoin(ArtisanProfile, 'ap', 'ap.id = b.artisanId')
      .innerJoin(Account, 'ac', 'ac.id = ap.accountId')
      .where("b.status = 'published'")
      .andWhere("pr.form IN ('cut', 'arrangement')")
      .andWhere("pr.status = 'visible'")
      .andWhere('pr.artisanId = ap.id')
      .andWhere(activeFarmSql('ap', 'ac'))
      .andWhere('ap.publicReady = :ready', { ready: true })
      .andWhere('b.startDate <= :today', { today })
      .andWhere('(b.expectedHarvestOn IS NULL OR b.expectedHarvestOn >= :oldest)', { oldest })
      .orderBy('b.publishedAt', 'DESC', 'NULLS LAST')
      .addOrderBy('b.code', 'ASC')
      .getMany();
    const seasonal = new Set(seasonProductIds);
    // Sort ổn định để giữ thứ tự ngày công bố trong mỗi nhóm ưu tiên.
    candidates.sort(
      (a, b) => Number(seasonal.has(a.productId)) - Number(seasonal.has(b.productId)),
    );
    const picked: Batch[] = [];
    const seenProducts = new Set<string>();
    const seenArtisans = new Set<string>();
    for (const batch of candidates) {
      if (seenProducts.has(batch.productId) || seenArtisans.has(batch.artisanId)) continue;
      seenProducts.add(batch.productId);
      seenArtisans.add(batch.artisanId);
      picked.push(batch);
      if (picked.length === 3) break;
    }
    const ongoing = (b: Batch) =>
      b.startDate <= today && b.expectedHarvestOn !== null && b.expectedHarvestOn >= today;
    if (picked.length > 1 && !picked.some(ongoing)) {
      const next = candidates.find(ongoing);
      if (next) {
        const sameArtisan = picked.findIndex((batch) => batch.artisanId === next.artisanId);
        picked[sameArtisan === -1 ? picked.length - 1 : sameArtisan] = next;
      }
    }
    return picked;
  }

  /**
   * S-1: Chọn tối đa 8 sản phẩm theo vòng từng nhà vườn (mỗi vườn 1 sản phẩm trước khi lấy thêm),
   * ưu tiên khác loại hoa và không trùng ảnh bìa theo băm nội dung ảnh thu nhỏ.
   */
  private async pickSeasonalProducts(pool: Product[], limit = 8): Promise<Product[]> {
    if (pool.length === 0) return [];
    const images = await this.media.forOwners(
      PRODUCT_OWNER,
      pool.map((p) => p.id),
    );
    const coverKeyCache = new Map<string, string>();
    const coverKeyOf = async (product: Product): Promise<string> => {
      const cover = images.get(product.id)?.[0];
      if (!cover) return `none:${product.id}`;
      const cached = coverKeyCache.get(cover.id);
      if (cached) return cached;
      const digest = await this.media.thumbDigest(cover.id);
      const key = digest
        ? `sha256:${digest}`
        : cover.alt
          ? `alt:${cover.alt}:${cover.width}x${cover.height}`
          : `id:${cover.id}`;
      coverKeyCache.set(cover.id, key);
      return key;
    };

    const queues = new Map<string, Product[]>();
    for (const item of pool) {
      const list = queues.get(item.artisanId);
      if (list) list.push(item);
      else queues.set(item.artisanId, [item]);
    }
    const gardens = [...queues.entries()].map(([artisanId, items]) => ({ artisanId, items }));
    const picked: Product[] = [];
    const usedCovers = new Set<string>();
    const categoryCounts = new Map<string, number>();

    const take = (
      garden: { artisanId: string; items: Product[] },
      index: number,
      coverKey: string,
    ) => {
      const [chosen] = garden.items.splice(index, 1);
      picked.push(chosen!);
      usedCovers.add(coverKey);
      categoryCounts.set(chosen!.categoryId, (categoryCounts.get(chosen!.categoryId) ?? 0) + 1);
    };

    while (picked.length < limit) {
      const roundPicked = new Set<string>();
      for (const garden of gardens) {
        if (picked.length >= limit) break;
        if (roundPicked.has(garden.artisanId) || garden.items.length === 0) continue;
        for (let i = 0; i < garden.items.length; i++) {
          const item = garden.items[i]!;
          if ((categoryCounts.get(item.categoryId) ?? 0) > 0) continue;
          const key = await coverKeyOf(item);
          if (usedCovers.has(key)) continue;
          take(garden, i, key);
          roundPicked.add(garden.artisanId);
          break;
        }
      }
      for (const garden of gardens) {
        if (picked.length >= limit) break;
        if (roundPicked.has(garden.artisanId) || garden.items.length === 0) continue;
        let best: { index: number; key: string; count: number } | null = null;
        for (let i = 0; i < garden.items.length; i++) {
          const item = garden.items[i]!;
          const key = await coverKeyOf(item);
          if (usedCovers.has(key)) continue;
          const count = categoryCounts.get(item.categoryId) ?? 0;
          if (!best || count < best.count) {
            best = { index: i, key, count };
            if (count <= 1) break;
          }
        }
        if (best) {
          take(garden, best.index, best.key);
          roundPicked.add(garden.artisanId);
        }
      }
      if (roundPicked.size === 0) break;
    }

    // Chỉ lấy thêm (kể cả trùng ảnh bìa ở dữ liệu thử nghiệm nhỏ) nếu chưa đủ số lượng.
    while (picked.length < limit) {
      let progressed = false;
      for (const garden of gardens) {
        if (picked.length >= limit) break;
        if (garden.items.length === 0) continue;
        const chosen = garden.items.shift()!;
        picked.push(chosen);
        progressed = true;
      }
      if (!progressed) break;
    }
    return picked;
  }

  /** Trang chủ triển lãm (SRS 7.3, luồng 1): nhà vườn tiêu biểu, hoa vào mùa, lô mới, tin công khai. */
  async home() {
    const now = this.clock.now();
    const month = Number(vnDate(now).slice(5, 7));
    const [categories, artisans, allVisible, news, stats, fieldStatus] = await Promise.all([
      this.listCategories(),
      this.profiles
        .createQueryBuilder('p')
        .innerJoin(Account, 'a', 'a.id = p.accountId')
        .where(activeFarmSql('p', 'a'))
        .andWhere('p.publicReady = :ready', { ready: true })
        .orderBy('p.generations', 'DESC', 'NULLS LAST')
        .addOrderBy('p.name', 'ASC')
        .take(6)
        .getMany(),
      this.visibleProductsQuery()
        .select([
          'p.id',
          'p.slug',
          'p.name',
          'p.form',
          'p.unit',
          'p.referencePrice',
          'p.retailEnabled',
          'p.wholesaleEnabled',
          'p.retailPrice',
          'p.isSampleBox',
          'p.priceUpdatedAt',
          'p.featured',
          'p.artisanId',
          'p.categoryId',
          'p.seasonMonths',
          'p.createdAt',
        ])
        .orderBy('p.createdAt', 'DESC')
        .addOrderBy('p.id', 'ASC')
        .getMany(),
      this.news.find({
        where: { status: 'published', scope: 'public' },
        order: { pinned: 'DESC', publishedAt: 'DESC' },
        take: 3,
      }),
      this.homeStats(),
      this.homeFieldStatus(now),
    ]);
    const seasonalPool = allVisible.filter((p) => p.seasonMonths?.includes(month));
    const inSeason = seasonalPool.length >= 4;
    const pickedProducts = await this.pickSeasonalProducts(inSeason ? seasonalPool : allVisible, 8);
    const products = await this.toListItems(pickedProducts);
    const [avatars, gardens, newest] = await Promise.all([
      this.media.forOwners(
        'artisan-avatar',
        artisans.map((a) => a.id),
      ),
      this.media.forOwners(
        'artisan-garden',
        artisans.map((a) => a.id),
      ),
      this.homeBatches(
        products.slice(0, 5).map((p) => p.id),
        now,
      ),
    ]);
    const productIds = newest.map((b) => b.productId);
    const batchArtisanIds = [...new Set(newest.map((b) => b.artisanId))];
    const [productNames, productImages, milestones, batchArtisans] = await Promise.all([
      productIds.length ? this.products.findBy({ id: In(productIds) }) : [],
      productIds.length ? this.media.forOwners(PRODUCT_OWNER, productIds) : new Map(),
      newest.length
        ? this.dataSource.getRepository(Milestone).find({
            where: { batchId: In(newest.map((b) => b.id)) },
            order: { doneOn: 'DESC', createdAt: 'DESC', id: 'DESC' },
          })
        : [],
      batchArtisanIds.length ? this.profiles.findBy({ id: In(batchArtisanIds) }) : [],
    ]);
    const milestoneImages = await this.media.forOwners(
      'milestone',
      milestones.map((m) => m.id),
    );
    const lotCovers = new Map<string, MediaView>();
    for (const milestone of milestones) {
      const images = milestoneImages.get(milestone.id);
      if (images?.length && !lotCovers.has(milestone.batchId)) {
        lotCovers.set(milestone.batchId, images[0]!);
      }
    }
    const featuredProfile =
      artisans.find((a) => visitStatus(a, now).state === 'open') ??
      artisans.find((a) => visitStatus(a, now).state === 'closed') ??
      artisans[0] ??
      null;
    const featuredCategory = featuredProfile
      ? categories.find((c) => c.id === featuredProfile.mainCategoryId)
      : null;
    const batchCoverIds = new Set<string>();
    const mappedBatches = newest.map((b) => {
      const batchArtisan = batchArtisans.find((a) => a.id === b.artisanId);
      const cover = lotCovers.get(b.id) ?? productImages.get(b.productId)?.[0] ?? null;
      if (cover?.id) batchCoverIds.add(cover.id);
      return {
        code: b.code,
        name: b.name,
        status: b.status,
        startDate: b.startDate,
        expectedHarvestOn: b.expectedHarvestOn,
        closedAt: b.closedAt?.toISOString() ?? null,
        productName: productNames.find((p) => p.id === b.productId)?.name ?? '',
        artisan: batchArtisan ? { slug: batchArtisan.slug, name: batchArtisan.name } : null,
        cover,
      };
    });
    const [experiences, moments, reviews] = await Promise.all([
      this.homeExperiences(now),
      this.homeMoments(now, batchCoverIds),
      this.homeReviews(),
    ]);
    return {
      stats,
      fieldStatus,
      seasonCalendar: categories.map((category) => ({
        slug: category.slug,
        name: category.name,
        months: [
          ...new Set(
            allVisible
              .filter((p) => p.categoryId === category.id)
              .flatMap((p) => p.seasonMonths ?? []),
          ),
        ].sort((a, b) => a - b),
      })),
      categories,
      seasonal: { month, inSeason, products },
      artisans: artisans.map((a) => {
        const mainCat = categories.find((c) => c.id === a.mainCategoryId);
        return {
          slug: a.slug,
          name: a.name,
          address: a.address,
          story: a.story ?? '',
          generations: a.generations,
          verified: true,
          mainCategory: mainCat ? { slug: mainCat.slug, name: mainCat.name } : null,
          visit: { status: visitStatus(a, now) },
          avatar: avatars.get(a.id)?.[0] ?? null,
          cover: gardens.get(a.id)?.[0] ?? avatars.get(a.id)?.[0] ?? null,
        };
      }),
      featuredArtisan: featuredProfile
        ? {
            slug: featuredProfile.slug,
            name: featuredProfile.name,
            address: featuredProfile.address,
            story: featuredProfile.story ?? '',
            generations: featuredProfile.generations,
            avatar: avatars.get(featuredProfile.id)?.[0] ?? null,
            mainCategory: featuredCategory
              ? { slug: featuredCategory.slug, name: featuredCategory.name }
              : null,
            visit: { status: visitStatus(featuredProfile, now) },
          }
        : null,
      batches: mappedBatches,
      experiences,
      moments,
      reviews,
      news: news.map((n) => ({
        slug: n.slug,
        title: n.title,
        category: n.category,
        publishedAt: n.publishedAt?.toISOString() ?? null,
      })),
    };
  }

  private async homeExperiences(now: Date) {
    const rows = await this.dataSource.query<
      {
        id: string;
        slug: string;
        title: string;
        type: string;
        durationMinutes: number;
        pricePerGuestVnd: string;
        artisanId: string;
        farmName: string;
        farmSlug: string;
      }[]
    >(
      `SELECT e.id, e.slug, e.title, e.type, e."durationMinutes", e."pricePerGuestVnd",
              e."artisanId", f.name AS "farmName", f.slug AS "farmSlug"
       FROM tour_experiences e
       JOIN artisan_profiles f ON f.id = e."artisanId"
       JOIN accounts a ON a.id = f."accountId"
       WHERE e.status = 'active' AND ${activeFarmSql('f', 'a')} AND f."publicReady" = true
       ORDER BY e."createdAt" DESC, e.id
       LIMIT 4`,
    );
    if (!rows.length) return [];
    const expIds = rows.map((r) => r.id);
    const artisanIds = [...new Set(rows.map((r) => r.artisanId))];
    const today = vnDate(now);
    const [tourPhotos, gardenPhotos, rawSlots] = await Promise.all([
      this.media.forOwners('tour-experience', expIds),
      this.media.forOwners('artisan-garden', artisanIds),
      this.dataSource.query<
        {
          id: string;
          experienceId: string;
          visitDate: string | Date;
          startTime: string;
          endTime: string;
          maxGuests: number;
          bookedGuests: number;
        }[]
      >(
        `SELECT id, "experienceId", CAST("visitDate" AS varchar(10)) AS "visitDate", "startTime", "endTime", "maxGuests", "bookedGuests"
         FROM tour_slots
         WHERE "experienceId" = ANY($1::uuid[])
           AND status = 'open'
           AND "visitDate" >= $2::date
           AND "bookedGuests" < "maxGuests"
         ORDER BY "visitDate" ASC, "startTime" ASC, id ASC`,
        [expIds, today],
      ),
    ]);
    const nextSlotByExp = new Map<
      string,
      { visitDate: string; startTime: string; endTime: string; spotsLeft: number }
    >();
    for (const slot of rawSlots) {
      if (nextSlotByExp.has(slot.experienceId)) continue;
      const visitDate = normalizeVisitDate(slot.visitDate);
      if (vnSlotTimestamp(visitDate, slot.startTime) <= now) continue;
      nextSlotByExp.set(slot.experienceId, {
        visitDate,
        startTime: slot.startTime,
        endTime: slot.endTime,
        spotsLeft: Math.max(0, slot.maxGuests - slot.bookedGuests),
      });
    }
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      type: row.type,
      durationMinutes: row.durationMinutes,
      pricePerGuestVnd: row.pricePerGuestVnd,
      farmName: row.farmName,
      farmSlug: row.farmSlug,
      cover: tourPhotos.get(row.id)?.[0] ?? gardenPhotos.get(row.artisanId)?.[0] ?? null,
      nextSlot: nextSlotByExp.get(row.id) ?? null,
    }));
  }

  private async homeMoments(now: Date, excludeMediaIds: Set<string>) {
    const today = vnDate(now);
    const milestones = await this.dataSource
      .getRepository(Milestone)
      .createQueryBuilder('m')
      .innerJoin(Batch, 'b', 'b.id = m.batchId')
      .innerJoin(Product, 'pr', 'pr.id = b.productId')
      .innerJoin(ArtisanProfile, 'ap', 'ap.id = b.artisanId')
      .innerJoin(Account, 'ac', 'ac.id = ap.accountId')
      .where('b.status IN (:...statuses)', { statuses: PUBLIC_BATCH_STATUSES })
      .andWhere("pr.status = 'visible'")
      .andWhere(activeFarmSql('ap', 'ac'))
      .andWhere('ap.publicReady = :ready', { ready: true })
      .andWhere('b.startDate <= :today', { today })
      .select([
        'm.id AS id',
        'm.stage AS stage',
        'm.doneOn AS "doneOn"',
        'b.code AS "batchCode"',
        'ap.name AS "artisanName"',
        'ap.slug AS "artisanSlug"',
      ])
      .orderBy('m.doneOn', 'DESC')
      .addOrderBy('m.createdAt', 'DESC')
      .take(40)
      .getRawMany<{
        id: string;
        stage: string;
        doneOn: string;
        batchCode: string;
        artisanName: string;
        artisanSlug: string;
      }>();
    if (!milestones.length) return [];
    const milestoneImages = await this.media.forOwners(
      'milestone',
      milestones.map((m) => m.id),
    );
    const picked: {
      id: string;
      caption: string;
      stage: string;
      batchCode: string;
      artisanName: string;
      artisanSlug: string;
      media: MediaView;
    }[] = [];
    const seenBatches = new Set<string>();
    const seenImages = new Set<string>(excludeMediaIds);
    for (const m of milestones) {
      if (picked.length >= 8) break;
      if (seenBatches.has(m.batchCode)) continue;
      const imgs = milestoneImages.get(m.id);
      const img = imgs?.find((item) => !seenImages.has(item.id));
      if (!img) continue;
      seenBatches.add(m.batchCode);
      seenImages.add(img.id);
      picked.push({
        id: img.id,
        caption: `${m.stage} · ${m.artisanName}`,
        stage: m.stage,
        batchCode: m.batchCode,
        artisanName: m.artisanName,
        artisanSlug: m.artisanSlug,
        media: img,
      });
    }
    return picked;
  }

  private async homeReviews() {
    const rows = await this.dataSource
      .getRepository(Review)
      .createQueryBuilder('r')
      .innerJoin(ArtisanProfile, 'ap', 'ap.id = r.artisanId')
      .innerJoin(Account, 'fa', 'fa.id = ap.accountId')
      .innerJoin(Account, 'ba', 'ba.id = r.buyerId')
      .where("r.status = 'published'")
      .andWhere(activeFarmSql('ap', 'fa'))
      .andWhere('ap.publicReady = :ready', { ready: true })
      .andWhere('r.comment IS NOT NULL AND LENGTH(TRIM(r.comment)) > 0')
      .select([
        'r.id AS id',
        'r.overallRating AS "overallRating"',
        'r.comment AS comment',
        'r.createdAt AS "createdAt"',
        'ap.slug AS "artisanSlug"',
        'ap.name AS "artisanName"',
        'ba.fullName AS "buyerName"',
      ])
      .orderBy('r.createdAt', 'DESC')
      .take(3)
      .getRawMany<{
        id: string;
        overallRating: number | string;
        comment: string;
        createdAt: Date | string;
        artisanSlug: string;
        artisanName: string;
        buyerName: string;
      }>();
    return rows.map((r) => ({
      id: r.id,
      overallRating: Number(r.overallRating),
      comment: r.comment,
      buyerName: r.buyerName,
      artisan: { slug: r.artisanSlug, name: r.artisanName },
      createdAt: new Date(r.createdAt).toISOString(),
    }));
  }

  /** TK-05: chỉ tổng hợp lô thuộc cùng phạm vi sản phẩm công khai; ngày theo Clock. */
  private async homeFieldStatus(now: Date) {
    const today = vnDate(now);
    const [counts, publicProfiles] = await Promise.all([
      this.visibleProductsQuery()
        .innerJoin(Batch, 'b', 'b.productId = p.id AND b.artisanId = ap.id')
        .select(
          `COALESCE(SUM(CASE WHEN b.status = 'published' AND b.startDate <= :today
        AND b.expectedHarvestOn > :soon THEN 1 ELSE 0 END), 0)`,
          'growing',
        )
        .addSelect(
          `COALESCE(SUM(CASE WHEN b.status = 'published' AND b.startDate <= :today
        AND b.expectedHarvestOn BETWEEN :today AND :soon THEN 1 ELSE 0 END), 0)`,
          'harvestSoon',
        )
        .addSelect(
          `COALESCE(SUM(CASE WHEN
        (b.status = 'published' AND b.startDate <= :today
          AND b.expectedHarvestOn >= :recent AND b.expectedHarvestOn < :today)
        OR (b.status = 'closed' AND b.closedAt BETWEEN :recentStart AND :now) THEN 1 ELSE 0 END), 0)`,
          'harvested',
        )
        .setParameters({
          today,
          soon: addDays(today, 14),
          recent: addDays(today, -30),
          recentStart: new Date(`${addDays(today, -30)}T00:00:00+07:00`),
          now,
        })
        .getRawOne<{ growing: string; harvestSoon: string; harvested: string }>(),
      this.profiles
        .createQueryBuilder('p')
        .innerJoin(Account, 'a', 'a.id = p.accountId')
        .where(activeFarmSql('p', 'a'))
        .andWhere('p.publicReady = :ready', { ready: true })
        .getMany(),
    ]);
    const openFarms = publicProfiles.filter((p) => visitStatus(p, now).state === 'open').length;
    return {
      growing: Number(counts?.growing ?? 0),
      harvestSoon: Number(counts?.harvestSoon ?? 0),
      harvested: Number(counts?.harvested ?? 0),
      openFarms,
    };
  }

  private async homeStats() {
    const [artisans, products, batches] = await Promise.all([
      this.profiles
        .createQueryBuilder('p')
        .innerJoin(Account, 'a', 'a.id = p.accountId')
        .where(activeFarmSql('p', 'a'))
        .andWhere('p.publicReady = :ready', { ready: true })
        .getCount(),
      this.visibleProductsQuery().getCount(),
      this.batches.countBy({ status: In(PUBLIC_BATCH_STATUSES) }),
    ]);
    return { artisans, products, batches };
  }

  // ---------- nhà vườn quản lý sản phẩm (ART-02) ----------

  private async artisanProfile(user: AuthUser): Promise<ArtisanProfile> {
    const { profile } = await resolveFarmProfile(this.dataSource.manager, user);
    return profile;
  }

  /** Chủ sở hữu: kiểm tra trong service vì cần đọc dữ liệu (KT-04). */
  async ownProduct(user: AuthUser, id: string): Promise<Product> {
    const profile = await this.artisanProfile(user);
    const product = await this.products.findOneBy({ id });
    if (!product) throw notFound('Không tìm thấy sản phẩm.');
    if (product.artisanId !== profile.id) throw forbidden();
    return product;
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base = slugify(name) || 'san-pham';
    for (let n = 1; n < 100; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      if (!(await this.products.existsBy({ slug }))) return slug;
    }
    return `${base}-${Date.now().toString(36)}`;
  }

  private async validate(dto: ProductDto) {
    if (!(await this.categories.existsBy({ id: dto.categoryId }))) {
      throw invalid({ categoryId: ['Phân loại hoa không tồn tại.'] });
    }
    if (dto.unit === 'bo' && !dto.bundleSize) {
      throw invalid({ bundleSize: ['Đơn vị là bó thì cần nhập số cành mỗi bó.'] });
    }
    if (dto.retailEnabled && !dto.retailPrice) {
      throw invalid({ retailPrice: ['Vui lòng nhập giá bán lẻ khi bật kênh bán lẻ.'] });
    }
    try {
      return normalizeWholesaleTiers(dto.wholesaleTiers);
    } catch {
      throw invalid({ wholesaleTiers: ['Các bậc số lượng giá sỉ không được trùng nhau.'] });
    }
  }

  async listMine(user: AuthUser, query: { status?: string; q?: string; page: number }) {
    const profile = await this.artisanProfile(user);
    const qb = this.products.createQueryBuilder('p').where('p.artisanId = :id', { id: profile.id });
    if (query.status) qb.andWhere('p.status = :status', { status: query.status });
    if (query.q) {
      qb.andWhere(this.dialect.accentInsensitiveLike('p.name', 'q'), {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    const [rows, total] = await qb
      .orderBy('p.updatedAt', 'DESC')
      .addOrderBy('p.id', 'DESC')
      .skip((query.page - 1) * 20)
      .take(20)
      .getManyAndCount();
    if (!rows.length) return { total, items: [] };
    const [items, variantStock] = await Promise.all([
      this.toListItems(rows),
      this.variants.query<{ productId: string; unit: string; quantity: string }[]>(
        `SELECT "productId", unit, SUM("stockQty")::text AS quantity
         FROM product_variants
         WHERE "productId" = ANY($1) AND "isActive" = true
         GROUP BY "productId", unit ORDER BY unit`,
        [rows.map((row) => row.id)],
      ),
    ]);
    const byProduct = new Map<string, { unit: string; quantity: string }[]>();
    for (const { productId, unit, quantity } of variantStock) {
      const stock = byProduct.get(productId) ?? [];
      stock.push({ unit, quantity });
      byProduct.set(productId, stock);
    }
    return {
      total,
      items: items.map((item, i) => ({
        ...item,
        status: rows[i]!.status,
        stock: byProduct.get(item.id) ?? [],
      })),
    };
  }

  async getMine(user: AuthUser, id: string) {
    const product = await this.ownProduct(user, id);
    const [images, batches, variants] = await Promise.all([
      this.media.forOwners(PRODUCT_OWNER, [id]),
      this.batches.findBy({ productId: id }),
      this.variants.find({
        where: { productId: id },
        order: { position: 'ASC', createdAt: 'ASC' },
      }),
    ]);
    return {
      ...this.mineView(product),
      images: images.get(id) ?? [],
      publicBatches: batches.filter((b) => PUBLIC_BATCH_STATUSES.includes(b.status)).length,
      variants: variants.map((v) => this.variantView(v)),
    };
  }

  private mineView(p: Product) {
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      categoryId: p.categoryId,
      form: p.form,
      description: p.description,
      unit: p.unit,
      bundleSize: p.bundleSize,
      specNote: p.specNote,
      referencePrice: p.referencePrice,
      priceUpdatedAt: p.priceUpdatedAt.toISOString(),
      minWholesaleQty: p.minWholesaleQty,
      wholesaleEnabled: p.wholesaleEnabled,
      retailEnabled: p.retailEnabled,
      retailPrice: p.retailPrice,
      isSampleBox: p.isSampleBox,
      wholesaleTiers: p.wholesaleTiers ?? [],
      totalSold: p.totalSold,
      seasonMonths: p.seasonMonths ?? [],
      status: p.status,
      featured: p.featured,
    };
  }

  async create(user: AuthUser, dto: ProductDto) {
    const profile = await this.artisanProfile(user);
    const wholesaleTiers = await this.validate(dto);
    const product = await this.products.save(
      this.products.create({
        artisanId: profile.id,
        slug: await this.uniqueSlug(dto.name),
        name: dto.name,
        categoryId: dto.categoryId,
        form: dto.form,
        description: dto.description,
        unit: dto.unit,
        bundleSize: dto.unit === 'bo' ? (dto.bundleSize ?? null) : null,
        specNote: dto.specNote ?? null,
        referencePrice: dto.referencePrice,
        priceUpdatedAt: this.clock.now(),
        minWholesaleQty: dto.minWholesaleQty ?? null,
        wholesaleEnabled: dto.wholesaleEnabled ?? true,
        retailEnabled: dto.retailEnabled ?? false,
        retailPrice: dto.retailPrice ?? null,
        isSampleBox: dto.isSampleBox ?? false,
        wholesaleTiers,
        seasonMonths: dto.seasonMonths ?? null,
        featured: dto.featured ?? false,
        status: 'draft',
      }),
    );
    return { ...this.mineView(product), images: [], publicBatches: 0, variants: [] };
  }

  async update(user: AuthUser, id: string, dto: ProductDto) {
    const product = await this.ownProduct(user, id);
    const wholesaleTiers = await this.validate(dto);
    const priceChanged = product.referencePrice !== dto.referencePrice;
    Object.assign(product, {
      name: dto.name,
      categoryId: dto.categoryId,
      form: dto.form,
      description: dto.description,
      unit: dto.unit,
      bundleSize: dto.unit === 'bo' ? (dto.bundleSize ?? null) : null,
      specNote: dto.specNote ?? null,
      referencePrice: dto.referencePrice,
      minWholesaleQty: dto.minWholesaleQty ?? null,
      wholesaleEnabled: dto.wholesaleEnabled ?? product.wholesaleEnabled,
      retailEnabled: dto.retailEnabled ?? product.retailEnabled,
      retailPrice: dto.retailPrice === undefined ? product.retailPrice : dto.retailPrice,
      isSampleBox: dto.isSampleBox ?? product.isSampleBox,
      wholesaleTiers: dto.wholesaleTiers === undefined ? product.wholesaleTiers : wholesaleTiers,
      seasonMonths: dto.seasonMonths ?? null,
      featured: dto.featured ?? product.featured,
      ...(priceChanged ? { priceUpdatedAt: this.clock.now() } : {}),
    });
    await this.products.save(product);
    return this.getMine(user, id);
  }

  // ---------- biến thể sản phẩm (FR-CAT-02) ----------

  async listVariants(user: AuthUser, productId: string) {
    await this.ownProduct(user, productId);
    const rows = await this.variants.find({
      where: { productId },
      order: { position: 'ASC', createdAt: 'ASC' },
    });
    return rows.map((v) => this.variantView(v));
  }

  private validateVariant(dto: ProductVariantDto): void {
    if (dto.unit === 'bo' && !dto.bundleSize) {
      throw invalid({ bundleSize: ['Đơn vị là bó thì cần nhập số cành mỗi bó.'] });
    }
  }

  async createVariant(user: AuthUser, productId: string, dto: ProductVariantDto) {
    await this.ownProduct(user, productId);
    this.validateVariant(dto);
    const count = await this.variants.countBy({ productId });
    try {
      const saved = await this.variants.save(
        this.variants.create({
          productId,
          sku: dto.sku,
          label: dto.label,
          unit: dto.unit,
          bundleSize: dto.unit === 'bo' ? (dto.bundleSize ?? null) : null,
          wholesalePrice: dto.wholesalePrice ?? null,
          retailPrice: dto.retailPrice ?? null,
          stockQty: dto.stockQty,
          isSample: dto.isSample ?? false,
          isActive: dto.isActive ?? true,
          position: dto.position ?? count,
        }),
      );
      return this.variantView(saved);
    } catch (error) {
      if (this.dialect.isUniqueViolation(error)) {
        throw invalid({ sku: ['Mã SKU này đã tồn tại trong sản phẩm.'] });
      }
      throw error;
    }
  }

  async updateVariant(
    user: AuthUser,
    productId: string,
    variantId: string,
    dto: ProductVariantDto,
  ) {
    await this.ownProduct(user, productId);
    this.validateVariant(dto);
    const variant = await this.variants.findOneBy({ id: variantId, productId });
    if (!variant) throw notFound('Không tìm thấy quy cách biến thể.');
    Object.assign(variant, {
      sku: dto.sku,
      label: dto.label,
      unit: dto.unit,
      bundleSize: dto.unit === 'bo' ? (dto.bundleSize ?? null) : null,
      wholesalePrice: dto.wholesalePrice ?? null,
      retailPrice: dto.retailPrice ?? null,
      stockQty: dto.stockQty,
      isSample: dto.isSample ?? variant.isSample,
      isActive: dto.isActive ?? variant.isActive,
      position: dto.position ?? variant.position,
    });
    try {
      return this.variantView(await this.variants.save(variant));
    } catch (error) {
      if (this.dialect.isUniqueViolation(error)) {
        throw invalid({ sku: ['Mã SKU này đã tồn tại trong sản phẩm.'] });
      }
      throw error;
    }
  }

  async removeVariant(user: AuthUser, productId: string, variantId: string): Promise<void> {
    await this.ownProduct(user, productId);
    const result = await this.variants.delete({ id: variantId, productId });
    if (!result.affected) throw notFound('Không tìm thấy quy cách biến thể.');
  }

  /**
   * QT-SP-02: chỉ Đang hiển thị khi đủ ảnh và có ít nhất một lô đã công bố hoặc đã đóng.
   * Đây là cách bảo đảm sản phẩm không chỉ có giá mà phải có nhật ký sản xuất (Đề §3).
   */
  async show(user: AuthUser, id: string) {
    const product = await this.ownProduct(user, id);
    if (product.status === 'visible') return this.getMine(user, id);
    const [imageCount, publicBatches] = await Promise.all([
      this.media.countFor(PRODUCT_OWNER, id),
      this.batches.countBy({ productId: id, status: In(PUBLIC_BATCH_STATUSES) }),
    ]);
    const missing: string[] = [];
    if (imageCount < 1) missing.push('Tải lên ít nhất 1 ảnh sản phẩm.');
    if (publicBatches < 1) {
      missing.push(
        'Tạo một lô hoa cho sản phẩm này, ghi nhật ký rồi công bố lô trước khi hiển thị.',
      );
    }
    if (missing.length > 0) {
      throw conflict(`Chưa thể hiển thị sản phẩm. ${missing.join(' ')}`, 'PRODUCT_NOT_READY', {
        missing,
      });
    }
    product.status = 'visible';
    await this.products.save(product);
    return this.getMine(user, id);
  }

  async hide(user: AuthUser, id: string) {
    const product = await this.ownProduct(user, id);
    if (product.status !== 'visible') {
      throw conflict('Chỉ ẩn được sản phẩm đang hiển thị.', 'CONFLICT', this.mineView(product));
    }
    product.status = 'hidden';
    await this.products.save(product);
    return this.getMine(user, id);
  }

  /** QT-SP-09: sản phẩm đã có lô công bố không xóa được, chỉ Tạm ẩn. */
  async remove(user: AuthUser, id: string): Promise<void> {
    const product = await this.ownProduct(user, id);
    if (product.status === 'visible') {
      throw conflict('Hãy ẩn sản phẩm trước khi xóa.', 'CONFLICT');
    }
    const batches = await this.batches.countBy({ productId: id });
    if (batches > 0) {
      throw conflict(
        'Sản phẩm đã có lô hoa nên không xóa được, để liên kết từ trang truy xuất không bị gãy. Hãy chọn Tạm ẩn.',
        'PRODUCT_HAS_BATCHES',
      );
    }
    const removedIds = await this.dataSource.transaction(async (manager) => {
      const ids = await this.media.removeAll(manager, PRODUCT_OWNER, id);
      await manager.getRepository(Product).delete({ id });
      return ids;
    });
    await this.media.purgeFiles(removedIds);
  }

  /** Khi lô công khai cuối cùng của sản phẩm bị thu hồi, sản phẩm tự Tạm ẩn (SRS 7.3, Ngoại lệ). */
  async hideIfNoPublicBatch(manager: EntityManager, productId: string): Promise<Product | null> {
    const product = await manager.getRepository(Product).findOneBy({ id: productId });
    if (!product || product.status !== 'visible') return null;
    const remaining = await manager
      .getRepository(Batch)
      .countBy({ productId, status: In(PUBLIC_BATCH_STATUSES) });
    if (remaining > 0) return null;
    product.status = 'hidden';
    await manager.getRepository(Product).save(product);
    return product;
  }
}
