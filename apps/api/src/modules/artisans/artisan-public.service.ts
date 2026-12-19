import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { escapeLike } from '../../common/dto.js';
import { notFound } from '../../common/http.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { Account } from '../auth/account.entity.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { getRetailOffers } from '../catalog/retail-offer.js';
import { MediaService } from '../media/media.service.js';
import type { MediaView } from '../media/media.service.js';
import { EMPTY_FARM_METRICS, FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { deriveFarmBadges } from '../reviews/review-rules.js';
import { Batch, Milestone } from '../traceability/traceability.entities.js';
import { batchCapacity } from '../traceability/batch-rules.js';
import { TourExperience } from '../tourism/tourism.entities.js';
import { visitStatus } from '../village-map/visit-status.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { OWNER } from './artisan-guards.js';
import { ArtisanViewService } from './artisan-views.service.js';
import { activeFarmSql } from './farm-access.js';
import { gardenPreview } from './garden-preview.js';
import { Certificate } from './certificate.entity.js';

/** Trang công khai của nhà vườn: danh sách, gợi ý theo tên, chi tiết và thẻ tóm tắt cho module khác. */
@Injectable()
export class ArtisanPublicService {
  constructor(
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Certificate) private readonly certificates: Repository<Certificate>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(Batch) private readonly batches: Repository<Batch>,
    @InjectRepository(Milestone) private readonly milestones: Repository<Milestone>,
    private readonly media: MediaService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly views: ArtisanViewService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  private publicQuery() {
    return this.profiles
      .createQueryBuilder('p')
      .innerJoin(Account, 'a', 'a.id = p.accountId')
      .where(activeFarmSql('p', 'a'))
      .andWhere('p.publicReady = :ready', { ready: true });
  }

  async options(q?: string): Promise<{ slug: string; name: string }[]> {
    const qb = this.publicQuery().select(['p.slug AS slug', 'p.name AS name']);
    if (q) {
      qb.andWhere(this.dialect.accentInsensitiveLike('p.name', 'q'), {
        q: `%${escapeLike(q)}%`,
      });
    }
    return qb.orderBy('p.name', 'ASC').addOrderBy('p.id', 'ASC').limit(20).getRawMany();
  }

  async listPublic(query: { q?: string; category?: string; page: number; pageSize: number }) {
    const qb = this.publicQuery();
    if (query.q) {
      qb.andWhere(this.dialect.accentInsensitiveLike('p.name', 'q'), {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    if (query.category) {
      qb.innerJoin(FlowerCategory, 'c', 'c.id = p.mainCategoryId').andWhere('c.slug = :category', {
        category: query.category,
      });
    }
    const [rows, total] = await qb
      .orderBy('p.name', 'ASC')
      .addOrderBy('p.id', 'ASC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    const ids = rows.map((r) => r.id);
    const [avatars, gardens, cats, metricsMap] = await Promise.all([
      this.media.forOwners(OWNER.avatar, ids),
      this.media.forOwners(OWNER.garden, ids, gardenPreview),
      this.categories.findBy({ id: In(rows.map((r) => r.mainCategoryId)) }),
      this.farmMetrics.forArtisans(ids),
    ]);
    const now = this.clock.now();
    return {
      total,
      items: rows.map((p) => {
        const m = metricsMap.get(p.id) ?? EMPTY_FARM_METRICS;
        return {
          slug: p.slug,
          name: p.name,
          address: p.address,
          avatar: avatars.get(p.id)?.[0] ?? null,
          cover: gardens.get(p.id)?.[0] ?? avatars.get(p.id)?.[0] ?? null,
          mainCategory: cats.find((c) => c.id === p.mainCategoryId)?.name ?? null,
          generations: p.generations,
          foundedYear: p.foundedYear,
          visit: visitStatus(p, now),
          metrics: {
            averageRating: m.averageRating,
            reviewCount: m.reviewCount,
            completedOrdersCount: m.completedOrdersCount,
          },
        };
      }),
    };
  }

  async detailPublic(slug: string) {
    const profile = await this.publicQuery().andWhere('p.slug = :slug', { slug }).getOne();
    if (!profile) throw notFound('Không tìm thấy nhà vườn.', 'ARTISAN_NOT_FOUND');
    const [account, avatar, garden, certs, category, metricsMap, featuredRows, activeBatchRows] =
      await Promise.all([
        this.accounts.findOneByOrFail({ id: profile.accountId }),
        this.media.forOwners(OWNER.avatar, [profile.id]),
        this.media.forOwners(OWNER.garden, [profile.id]),
        this.certificates.find({ where: { artisanId: profile.id }, order: { issuedOn: 'DESC' } }),
        this.categories.findOneBy({ id: profile.mainCategoryId }),
        this.farmMetrics.forArtisans([profile.id]),
        this.products.find({
          where: { artisanId: profile.id, status: 'visible', featured: true },
          order: { totalSold: 'DESC', createdAt: 'DESC', id: 'ASC' },
          take: 6,
        }),
        this.batches.find({
          where: { artisanId: profile.id, status: 'published' },
          order: { publishedAt: 'DESC', createdAt: 'DESC' },
          take: 6,
        }),
      ]);
    const featuredIds = featuredRows.map((p) => p.id);
    const batchIds = activeBatchRows.map((b) => b.id);
    const batchProductIds = [...new Set(activeBatchRows.map((b) => b.productId))];
    const [
      certImages,
      productImages,
      productCats,
      batchProducts,
      batchMilestones,
      experiences,
      offers,
    ] = await Promise.all([
      this.media.forOwners(
        OWNER.certificate,
        certs.map((c) => c.id),
      ),
      this.media.forOwners('product', [...new Set([...featuredIds, ...batchProductIds])]),
      featuredRows.length
        ? this.categories.findBy({ id: In([...new Set(featuredRows.map((p) => p.categoryId))]) })
        : Promise.resolve([]),
      batchProductIds.length
        ? this.products.findBy({ id: In(batchProductIds) })
        : Promise.resolve([]),
      batchIds.length
        ? this.milestones.find({
            where: { batchId: In(batchIds) },
            order: { doneOn: 'DESC', createdAt: 'DESC', id: 'DESC' },
          })
        : Promise.resolve([]),
      this.profiles.manager.getRepository(TourExperience).find({
        select: {
          id: true,
          slug: true,
          title: true,
          type: true,
          durationMinutes: true,
          pricePerGuestVnd: true,
        },
        where: { artisanId: profile.id, status: 'active' },
        order: { createdAt: 'DESC', id: 'ASC' },
        take: 6,
      }),
      getRetailOffers(this.products, featuredIds),
    ]);
    const milestoneImages = batchMilestones.length
      ? await this.media.forOwners(
          'milestone',
          batchMilestones.map((m) => m.id),
        )
      : new Map<string, MediaView[]>();
    const batchCovers = new Map<string, MediaView>();
    for (const m of batchMilestones) {
      const imgs = milestoneImages.get(m.id);
      if (imgs?.length && !batchCovers.has(m.batchId)) batchCovers.set(m.batchId, imgs[0]!);
    }
    const today = vnDate(this.clock.now());
    const metrics = metricsMap.get(profile.id) ?? EMPTY_FARM_METRICS;
    return {
      id: profile.id,
      slug: profile.slug,
      name: profile.name,
      address: profile.address,
      story: profile.story,
      foundedYear: profile.foundedYear,
      generations: profile.generations,
      phone:
        profile.showPhone && account.phone
          ? account.email.endsWith('@demo.vbloom.example')
            ? `09xx xxx ${account.phone.slice(-3)}`
            : account.phone
          : null,
      mainCategory: category ? { slug: category.slug, name: category.name } : null,
      avatar: avatar.get(profile.id)?.[0] ?? null,
      gardenPhotos: garden.get(profile.id) ?? [],
      certificates: certs.map((c) =>
        this.views.certificateView(c, certImages.get(c.id)?.[0] ?? null, today),
      ),
      location: { lat: profile.lat, lng: profile.lng },
      visit: this.views.visitView(profile),
      metrics,
      badges: deriveFarmBadges(metrics),
      featuredProducts: featuredRows.map((p) => {
        const cat = productCats.find((c) => c.id === p.categoryId);
        return {
          id: p.id,
          slug: p.slug,
          name: p.name,
          form: p.form,
          unit: p.unit,
          referencePrice: p.referencePrice,
          priceUpdatedAt: p.priceUpdatedAt.toISOString(),
          wholesaleEnabled: p.wholesaleEnabled,
          retailEnabled: p.retailEnabled,
          retailOffer: offers.find((row) => row.productId === p.id)?.offer ?? null,
          retailPrice: p.retailPrice,
          isSampleBox: p.isSampleBox,
          totalSold: p.totalSold,
          seasonMonths: p.seasonMonths ?? [],
          cover: productImages.get(p.id)?.[0] ?? null,
          artisan: {
            slug: profile.slug,
            name: profile.name,
            averageRating: metrics.averageRating,
            reviewCount: metrics.reviewCount,
          },
          category: cat ? { slug: cat.slug, name: cat.name } : null,
        };
      }),
      activeBatches: activeBatchRows.map((b) => ({
        code: b.code,
        name: b.name,
        status: b.status,
        startDate: b.startDate,
        expectedHarvestOn: b.expectedHarvestOn,
        expectedUnit: b.expectedUnit,
        ...batchCapacity(b),
        productName: batchProducts.find((p) => p.id === b.productId)?.name ?? '',
        cover: batchCovers.get(b.id) ?? productImages.get(b.productId)?.[0] ?? null,
      })),
      experiences,
    };
  }

  /** Tên và định danh công khai của các nhà vườn, dùng ghép vào danh sách ở module khác. */
  async publicCards(ids: string[]) {
    if (ids.length === 0)
      return new Map<string, { slug: string; name: string; avatar: MediaView | null }>();
    const rows = await this.profiles.findBy({ id: In(ids) });
    const avatars = await this.media.forOwners(OWNER.avatar, ids);
    return new Map(
      rows.map((p) => [
        p.id,
        { slug: p.slug, name: p.name, avatar: avatars.get(p.id)?.[0] ?? null },
      ]),
    );
  }
}
