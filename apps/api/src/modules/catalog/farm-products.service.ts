import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';

import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { escapeLike } from '../../common/dto.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';

import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import { slugify } from '../artisans/profile-rules.js';
import { MediaService } from '../media/media.service.js';

import { Batch } from '../traceability/traceability.entities.js';

import { FlowerCategory, Product, ProductVariant } from './catalog.entities.js';
import type { MyProductQuery, ProductDto } from './catalog.dto.js';
import { CatalogPublicService } from './catalog-public.service.js';
import { normalizeWholesaleTiers } from './catalog-rules.js';
import { PRODUCT_OWNER, PUBLIC_BATCH_STATUSES, variantView } from './catalog-queries.js';

/**
 * Nhà vườn quản lý sản phẩm của mình (ART-02): tạo, sửa, hiện/ẩn, xóa. Đăng ký chính sách ảnh sản phẩm
 * (`PRODUCT_OWNER`); ẩn tự động khi hết lô công khai (`hideIfNoPublicBatch`).
 */
@Injectable()
export class FarmProductService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(ProductVariant) private readonly variants: Repository<ProductVariant>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(Batch) private readonly batches: Repository<Batch>,
    private readonly clock: Clock,
    private readonly media: MediaService,
    private readonly publicCatalog: CatalogPublicService,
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
      lock: async (manager, user, ownerId) => {
        await this.ownProduct(user, ownerId, manager);
      },
      beforeRemove: async (ownerId, remaining, manager) => {
        const product = await manager.findOneBy(Product, { id: ownerId });
        if (product?.status === 'visible' && remaining < 1) {
          throw invalid({ images: ['Sản phẩm đang hiển thị cần giữ ít nhất 1 ảnh.'] });
        }
      },
    });
  }

  private async artisanProfile(user: AuthUser): Promise<ArtisanProfile> {
    const { profile } = await resolveFarmProfile(this.dataSource.manager, user);
    return profile;
  }

  /** Chủ sở hữu: kiểm tra trong service vì cần đọc dữ liệu (KT-04). */
  async ownProduct(user: AuthUser, id: string, tx?: EntityManager): Promise<Product> {
    const { profile } = await resolveFarmProfile(tx ?? this.dataSource.manager, user);
    const product = tx
      ? await tx.findOne(Product, { where: { id }, lock: { mode: 'pessimistic_write' } })
      : await this.products.findOneBy({ id });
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

  private async validate(dto: ProductDto, tx?: EntityManager) {
    const categories = tx ? tx.getRepository(FlowerCategory) : this.categories;
    if (!(await categories.existsBy({ id: dto.categoryId }))) {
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

  async listMine(user: AuthUser, query: MyProductQuery & { page: number }) {
    const profile = await this.artisanProfile(user);
    const qb = this.products.createQueryBuilder('p').where('p.artisanId = :id', { id: profile.id });
    if (query.status) qb.andWhere('p.status = :status', { status: query.status });
    if (query.q) {
      qb.andWhere(this.dialect.accentInsensitiveLike('p.name', 'q'), {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    const sort = query.sort ?? 'updated';
    const direction =
      (query.dir ?? (sort === 'updated' ? 'desc' : 'asc')) === 'asc' ? 'ASC' : 'DESC';
    const variants = (select: string) =>
      qb
        .subQuery()
        .select(select)
        .from(ProductVariant, 'v')
        .where('v.productId = p.id AND v.isActive = true')
        .getQuery();
    // Cùng thứ tự giá và tình trạng với thẻ sản phẩm, áp dụng trên cả vườn trước khi lấy trang.
    switch (sort) {
      case 'name':
        qb.orderBy('LOWER(p.name)', direction);
        break;
      case 'price':
        qb.orderBy(
          'CASE WHEN p.wholesaleEnabled = true AND p.referencePrice > 0 THEN p.referencePrice WHEN p.retailEnabled = true THEN COALESCE(p.retailPrice, p.referencePrice) ELSE p.referencePrice END',
          direction,
        );
        break;
      case 'stock':
        qb.orderBy(variants('COALESCE(SUM(v.stockQty), 0)'), direction);
        break;
      case 'status':
        qb.orderBy(
          `CASE WHEN p.status = 'visible' AND NOT EXISTS ${variants('1')} THEN 0 WHEN p.status = 'visible' THEN 1 WHEN p.status = 'draft' THEN 2 ELSE 3 END`,
          direction,
        ).addOrderBy('LOWER(p.name)', direction);
        break;
      default:
        qb.orderBy('p.updatedAt', direction);
    }
    const [rows, total] = await qb
      .addOrderBy('p.id', direction)
      .skip((query.page - 1) * 20)
      .take(20)
      .getManyAndCount();
    if (!rows.length) return { total, items: [] };
    const [items, variantStock] = await Promise.all([
      this.publicCatalog.toListItems(rows),
      this.variants
        .createQueryBuilder('v')
        .select('v.productId', 'productId')
        .addSelect('v.unit', 'unit')
        .addSelect('SUM(v.stockQty)', 'quantity')
        .where('v.productId IN (:...productIds)', { productIds: rows.map((row) => row.id) })
        .andWhere('v.isActive = true')
        .groupBy('v.productId')
        .addGroupBy('v.unit')
        .orderBy('v.unit', 'ASC')
        .getRawMany<{ productId: string; unit: string; quantity: string | number }>(),
    ]);
    const byProduct = new Map<string, { unit: string; quantity: string }[]>();
    for (const { productId, unit, quantity } of variantStock) {
      const stock = byProduct.get(productId) ?? [];
      stock.push({ unit, quantity: String(quantity) });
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
      variants: variants.map((v) => variantView(v)),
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
    await this.dataSource.transaction(async (manager) => {
      const product = await this.ownProduct(user, id, manager);
      const wholesaleTiers = await this.validate(dto, manager);
      const priceChanged = product.referencePrice !== dto.referencePrice;
      if (product.categoryId !== dto.categoryId || product.unit !== dto.unit) {
        // Giữ lô và thanh toán đều khóa sản phẩm sau lô. Ở đây chỉ đọc lô
        // để không đảo thứ tự khóa và vẫn thấy lần giữ vừa chốt.
        const held = manager
          .createQueryBuilder(Batch, 'b')
          .where('b.productId = :id', { id })
          .andWhere('b.reservedQty > b.deliveredQty');
        if (product.categoryId === dto.categoryId) held.andWhere('b.expectedUnit IS NULL');
        if (await held.getExists())
          throw conflict(
            'Có đơn đang giữ hàng từ lô của sản phẩm. Hãy giữ nguyên loại hoa và đơn vị của lô đến khi giao hoặc trả chỗ.',
            'PRODUCT_BATCH_RESERVED',
          );
      }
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
      await manager.save(Product, product);
    });
    return this.getMine(user, id);
  }

  /**
   * QT-SP-02: chỉ Đang hiển thị khi đủ ảnh và có ít nhất một lô đã công bố hoặc đã đóng.
   * Đây là cách bảo đảm sản phẩm không chỉ có giá mà phải có nhật ký sản xuất (Đề §3).
   */
  async show(user: AuthUser, id: string) {
    await this.dataSource.transaction(async (manager) => {
      const product = await this.ownProduct(user, id, manager);
      if (product.status === 'visible') return;
      const imageCount = await this.media.countFor(PRODUCT_OWNER, id, manager);
      const publicBatches = await manager.countBy(Batch, {
        productId: id,
        status: In(PUBLIC_BATCH_STATUSES),
      });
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
      await manager.update(Product, id, { status: 'visible' });
    });
    return this.getMine(user, id);
  }

  async hide(user: AuthUser, id: string) {
    await this.dataSource.transaction(async (manager) => {
      const product = await this.ownProduct(user, id, manager);
      if (product.status !== 'visible') {
        throw conflict('Chỉ ẩn được sản phẩm đang hiển thị.', 'CONFLICT', this.mineView(product));
      }
      await manager.update(Product, id, { status: 'hidden' });
    });
    return this.getMine(user, id);
  }

  /** QT-SP-09: sản phẩm đã có lô công bố không xóa được, chỉ Tạm ẩn. */
  async remove(user: AuthUser, id: string): Promise<void> {
    const removedIds = await this.dataSource.transaction(async (manager) => {
      const product = await this.ownProduct(user, id, manager);
      if (product.status === 'visible') {
        throw conflict('Hãy ẩn sản phẩm trước khi xóa.', 'CONFLICT');
      }
      const batches = await manager.countBy(Batch, { productId: id });
      if (batches > 0) {
        throw conflict(
          'Sản phẩm đã có lô hoa nên không xóa được, để liên kết từ trang truy xuất không bị gãy. Hãy chọn Tạm ẩn.',
          'PRODUCT_HAS_BATCHES',
        );
      }
      const ids = await this.media.removeAll(manager, PRODUCT_OWNER, id);
      await manager.getRepository(Product).delete({ id });
      return ids;
    });
    await this.media.purgeFiles(removedIds);
  }

  /** Khi lô công khai cuối cùng của sản phẩm bị thu hồi, sản phẩm tự Tạm ẩn (SRS 7.3, Ngoại lệ). */
  async hideIfNoPublicBatch(manager: EntityManager, productId: string): Promise<Product | null> {
    const product = await manager.findOne(Product, {
      where: { id: productId },
      lock: { mode: 'pessimistic_write' },
    });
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
