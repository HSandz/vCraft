import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';

import { addDays, vnDate } from '../../common/dates.js';
import { Account } from '../auth/account.entity.js';

import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { activeFarmSql, tradingFarmSql } from '../artisans/farm-access.js';

import { MediaService } from '../media/media.service.js';
import type { MediaView } from '../media/media.service.js';
import { visitStatus } from '../village-map/visit-status.js';
import { Batch, Milestone } from '../traceability/traceability.entities.js';
import { NewsPost } from '../community/news.entity.js';

import { Product, ProductVariant } from './catalog.entities.js';
import { retailPromise } from '../retail/retail-rules.js';
import { CatalogCategoriesService } from './catalog-categories.service.js';
import { CatalogPublicService } from './catalog-public.service.js';
import { CatalogHomeSectionsService } from './catalog-home-sections.service.js';

import { PRODUCT_OWNER, PUBLIC_BATCH_STATUSES, visibleProductsQuery } from './catalog-queries.js';

/** Trang chủ triển lãm (SRS 7.3, luồng 1): nhà vườn tiêu biểu, hoa vào mùa, lô mới, tin công khai. */
@Injectable()
export class CatalogHomeService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Batch) private readonly batches: Repository<Batch>,
    @InjectRepository(NewsPost) private readonly news: Repository<NewsPost>,
    private readonly clock: Clock,
    private readonly media: MediaService,
    private readonly categoriesService: CatalogCategoriesService,
    private readonly publicCatalog: CatalogPublicService,
    private readonly sections: CatalogHomeSectionsService,
  ) {}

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
      .addSelect('CASE WHEN b.publishedAt IS NULL THEN 1 ELSE 0 END', 'unpublished')
      .orderBy('unpublished', 'ASC')
      .addOrderBy('b.publishedAt', 'DESC')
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

  /** Khác với lịch khai theo mùa, chỉ gắn nhãn lô đang nhận đơn khi ghép được biến thể bán lẻ. */
  private async openLotProducts(now: Date) {
    const rows = await visibleProductsQuery(this.products)
      .innerJoin(Batch, 'b', 'b.productId = p.id AND b.artisanId = ap.id')
      .innerJoin(
        ProductVariant,
        'v',
        'v.productId = p.id AND v.unit = COALESCE(b.expectedUnit, p.unit)',
      )
      .select('p.id', 'id')
      .distinct(true)
      .andWhere(tradingFarmSql('ap', 'ac'))
      .andWhere(
        "b.status = 'published' AND b.startDate <= :today AND (b.saleEndsOn IS NULL OR b.saleEndsOn >= :today)",
        { today: vnDate(now) },
      )
      .andWhere('COALESCE(b.harvestedQty, b.expectedQty) > b.reservedQty')
      .andWhere(
        '(b.harvestedQty > 0 OR (b.harvestedQty IS NULL AND b.expectedHarvestOn <= :deliveryOn))',
        { deliveryOn: retailPromise(now).deliveryOn },
      )
      .andWhere(
        'v.isActive = true AND v.stockQty > 0 AND p.retailEnabled = true AND COALESCE(v.retailPrice, p.retailPrice) > 0',
      )
      .getRawMany<{ id: string }>();
    return new Set(rows.map((row) => row.id));
  }

  /** Trang chủ triển lãm (SRS 7.3, luồng 1): nhà vườn tiêu biểu, hoa vào mùa, lô mới, tin công khai. */
  async home() {
    const now = this.clock.now();
    const month = Number(vnDate(now).slice(5, 7));
    const [categories, artisans, allVisible, news, stats, fieldStatus] = await Promise.all([
      this.categoriesService.listCategories(),
      this.profiles
        .createQueryBuilder('p')
        .innerJoin(Account, 'a', 'a.id = p.accountId')
        .where(activeFarmSql('p', 'a'))
        .andWhere('p.publicReady = :ready', { ready: true })
        .addSelect('CASE WHEN p.generations IS NULL THEN 1 ELSE 0 END', 'generations_missing')
        .orderBy('generations_missing', 'ASC')
        .addOrderBy('p.generations', 'DESC')
        .addOrderBy('p.name', 'ASC')
        .take(6)
        .getMany(),
      visibleProductsQuery(this.products)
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
      this.sections.homeFieldStatus(now),
    ]);
    // "Hoa đang mùa" là hoa đang nở để mua, không gồm cây giống (giống cách chọn lứa trang chủ).
    const flowers = allVisible.filter((p) => p.form !== 'seedling');
    const seasonalPool = flowers.filter((p) => p.seasonMonths?.includes(month));
    const inSeason = seasonalPool.length >= 4;
    const pickedProducts = await this.pickSeasonalProducts(inSeason ? seasonalPool : flowers, 8);
    const products = await this.publicCatalog.toListItems(pickedProducts);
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
        // Mốc có ảnh theo thứ tự thời gian, để trang chủ kể nhật ký mà không gọi thêm /api/trace.
        milestones: milestones
          .filter((m) => m.batchId === b.id && milestoneImages.get(m.id)?.length)
          .map((m) => ({
            id: m.id,
            stage: m.stage,
            doneOn: m.doneOn,
            cover: milestoneImages.get(m.id)![0]!,
          }))
          .reverse(),
      };
    });
    const [experiences, moments, reviews, openLots] = await Promise.all([
      this.sections.homeExperiences(now),
      this.sections.homeMoments(now, batchCoverIds),
      this.sections.homeReviews(),
      this.openLotProducts(now),
    ]);
    return {
      stats,
      fieldStatus,
      seasonAsOf: vnDate(now),
      seasonCalendar: categories.map((category) => {
        const matching = allVisible.filter((p) => p.categoryId === category.id);
        const months = (products: Product[]) =>
          [...new Set(products.flatMap((p) => p.seasonMonths ?? []))].sort((a, b) => a - b);
        return {
          slug: category.slug,
          name: category.name,
          months: months(matching),
          openLotMonths: months(matching.filter((p) => openLots.has(p.id))),
        };
      }),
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

  private async homeStats() {
    const [artisans, products, batches] = await Promise.all([
      this.profiles
        .createQueryBuilder('p')
        .innerJoin(Account, 'a', 'a.id = p.accountId')
        .where(activeFarmSql('p', 'a'))
        .andWhere('p.publicReady = :ready', { ready: true })
        .getCount(),
      visibleProductsQuery(this.products).getCount(),
      this.batches.countBy({ status: In(PUBLIC_BATCH_STATUSES) }),
    ]);
    return { artisans, products, batches };
  }
}
