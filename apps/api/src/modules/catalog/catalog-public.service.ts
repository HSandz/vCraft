import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { publicProductPhotos } from './product-photos.js';
import { getRetailOffers, retailVariant, sampleVariant } from './retail-offer.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { escapeLike } from '../../common/dto.js';
import { notFound } from '../../common/http.js';
import { addDays, vnDate } from '../../common/dates.js';

import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { isFarmTradingEligible, tradingFarmSql } from '../artisans/farm-access.js';

import { MediaService } from '../media/media.service.js';

import { visitStatus } from '../village-map/visit-status.js';
import { Batch } from '../traceability/traceability.entities.js';

import { EMPTY_FARM_METRICS, FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { FarmMetrics } from '../reviews/review.entities.js';
import { FlowerCategory, Product, ProductVariant } from './catalog.entities.js';

import {
  PRODUCT_OWNER,
  PUBLIC_BATCH_STATUSES,
  variantView,
  visibleProductsQuery,
} from './catalog-queries.js';

/** Danh mục sản phẩm công khai: danh sách có bộ lọc/sắp xếp/phân trang và chi tiết một sản phẩm. */
@Injectable()
export class CatalogPublicService {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(ProductVariant) private readonly variants: Repository<ProductVariant>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Batch) private readonly batches: Repository<Batch>,
    private readonly clock: Clock,
    private readonly media: MediaService,
    private readonly farmMetrics: FarmMetricsService,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  async toListItems(rows: Product[], sample = false) {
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
      const canTransact = artisan ? isFarmTradingEligible(artisan) : false;
      const offer = canTransact ? (variantMap.get(p.id)?.offer ?? null) : null;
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
        canTransact,
        retailAvailable: canTransact && (p.retailEnabled || p.isSampleBox),
        totalSold: p.totalSold,
        variantCount: variantMap.get(p.id)?.count ?? 0,
        retailOffer: offer,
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
    const qb = visibleProductsQuery(this.products);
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
        `offer.id = (${(query.channel === 'sample' ? sampleVariant : retailVariant)(qb.connection)})`,
      );
      qb.andWhere(query.channel === 'sample' ? 'p.isSampleBox = true' : 'p.retailEnabled = true');
      qb.andWhere(tradingFarmSql('ap', 'ac'));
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
      qb.setParameter('stockToday', vnDate(this.clock.now()));
      qb.andWhere((outer) => {
        const variantStock = outer
          .subQuery()
          .select('1')
          .from(ProductVariant, 'pv')
          .where('pv.productId = p.id')
          .andWhere('pv.isActive = true')
          .andWhere('pv.stockQty > 0')
          .getQuery();
        const batchStock = outer
          .subQuery()
          .select('1')
          .from(Batch, 'b_stock')
          .where('b_stock.productId = p.id')
          .andWhere('b_stock.artisanId = ap.id')
          .andWhere(
            "b_stock.status = 'published' AND (b_stock.saleEndsOn IS NULL OR b_stock.saleEndsOn >= :stockToday)",
          )
          .andWhere(
            `(COALESCE(b_stock.harvestedQty, b_stock.expectedQty) IS NULL
              OR COALESCE(b_stock.harvestedQty, b_stock.expectedQty) - b_stock.reservedQty > 0)`,
          )
          .getQuery();
        return `(EXISTS ${variantStock} OR EXISTS ${batchStock})`;
      });
    }
    if (query.month) {
      qb.andWhere(this.dialect.jsonArrayContains('p.seasonMonths', 'month'), {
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
      if (mixed)
        qb.leftJoin(ProductVariant, 'offer', `offer.id = (${retailVariant(qb.connection)})`);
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
        .addSelect('CASE WHEN fm.averageRating IS NULL THEN 1 ELSE 0 END', 'rating_missing')
        .addSelect('CASE WHEN fm.reviewCount IS NULL THEN 1 ELSE 0 END', 'reviews_missing')
        .orderBy('rating_missing', 'ASC')
        .addOrderBy('fm.averageRating', 'DESC')
        .addOrderBy('reviews_missing', 'ASC')
        .addOrderBy('fm.reviewCount', 'DESC')
        .addOrderBy('p.createdAt', 'DESC');
    } else if (query.sort === 'newest') {
      qb.orderBy('p.createdAt', 'DESC');
    } else {
      // Thứ tự mặc định mở đầu bằng hoa đang nở: cây giống xếp sau, trong mỗi nhóm vẫn mới nhất trước.
      qb.addSelect("CASE WHEN p.form = 'seedling' THEN 1 ELSE 0 END", 'nursery_last')
        .orderBy('nursery_last', 'ASC')
        .addOrderBy('p.createdAt', 'DESC');
    }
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

  async detailPublic(slug: string) {
    const product = await visibleProductsQuery(this.products)
      .andWhere('p.slug = :slug', { slug })
      .getOne();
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
    const canTransact = isFarmTradingEligible(artisan);
    return {
      ...item,
      canTransact,
      retailAvailable: canTransact && (product.retailEnabled || product.isSampleBox),
      description: product.description,
      bundleSize: product.bundleSize,
      specNote: product.specNote,
      minWholesaleQty: product.minWholesaleQty,
      wholesaleTiers: product.wholesaleTiers ?? [],
      seasonMonths: product.seasonMonths ?? [],
      images: images.get(product.id) ?? [],
      variants: variants.map((v) => ({
        ...variantView(v),
        farmCanTransact: canTransact,
      })),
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
}
