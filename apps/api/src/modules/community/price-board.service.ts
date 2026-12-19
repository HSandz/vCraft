import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager, SelectQueryBuilder } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { invalid, notFound } from '../../common/http.js';
import { FlowerCategory } from '../catalog/catalog.entities.js';
import { WholesalePriceEntry } from './price-board.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { PriceBoardQuery, SavePriceEntryDto } from './price-board.dto.js';

export interface PriceBoardEntry {
  id: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  flowerLabel: string;
  grade: string;
  unit: string;
  minPriceVnd: string;
  maxPriceVnd: string;
  trend: 'up' | 'down' | 'flat';
  effectiveWeek: string;
  note: string | null;
  updatedAt: Date;
}

@Injectable()
export class PriceBoardService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly history: HistoryService,
  ) {}

  /** Dòng bảng giá kèm loại hoa; một câu nối thực thể dùng cho danh sách và chi tiết. */
  private entries(
    manager: EntityManager,
    filter: (qb: SelectQueryBuilder<WholesalePriceEntry>) => void,
  ): Promise<PriceBoardEntry[]> {
    const qb = manager
      .createQueryBuilder(WholesalePriceEntry, 'e')
      .innerJoin(FlowerCategory, 'c', 'c.id = e.categoryId')
      .select([
        'e.id AS id',
        'e.categoryId AS "categoryId"',
        'c.slug AS "categorySlug"',
        'c.name AS "categoryName"',
        'e.flowerLabel AS "flowerLabel"',
        'e.grade AS grade',
        'e.unit AS unit',
        'e.minPriceVnd AS "minPriceVnd"',
        'e.maxPriceVnd AS "maxPriceVnd"',
        'e.trend AS trend',
        'e.effectiveWeek AS "effectiveWeek"',
        'e.note AS note',
        'e.updatedAt AS "updatedAt"',
      ]);
    filter(qb);
    return qb.getRawMany<PriceBoardEntry>();
  }

  async list(query: PriceBoardQuery = {}) {
    const weeksRows = await this.database
      .getRepository(WholesalePriceEntry)
      .createQueryBuilder('e')
      .select('e.effectiveWeek', 'effectiveWeek')
      .distinct(true)
      .orderBy('e.effectiveWeek', 'DESC')
      .limit(12)
      .getRawMany<{ effectiveWeek: string }>();
    const weeks = weeksRows.map((w) => w.effectiveWeek);
    const selectedWeek = query.week || weeks[0] || null;
    if (!selectedWeek) {
      return { effectiveWeek: null, weeks: [], items: [] as PriceBoardEntry[] };
    }
    const items = await this.entries(this.database.manager, (qb) => {
      qb.where('e.effectiveWeek = :week', { week: selectedWeek });
      if (query.category) qb.andWhere('c.slug = :category', { category: query.category });
      qb.orderBy('c.name', 'ASC')
        .addOrderBy('e.flowerLabel', 'ASC')
        .addOrderBy('e.grade', 'ASC')
        .addOrderBy('e.id', 'ASC');
    });
    return { effectiveWeek: selectedWeek, weeks, items };
  }

  async create(user: AuthUser, dto: SavePriceEntryDto) {
    if (BigInt(dto.maxPriceVnd) < BigInt(dto.minPriceVnd)) {
      throw invalid({ maxPriceVnd: ['Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.'] });
    }
    return this.database.transaction(async (manager) => {
      if (!(await manager.existsBy(FlowerCategory, { id: dto.categoryId })))
        throw invalid({ categoryId: ['Loại hoa không tồn tại.'] });
      const now = this.clock.now();
      const { identifiers } = await manager.insert(WholesalePriceEntry, {
        categoryId: dto.categoryId,
        flowerLabel: dto.flowerLabel,
        grade: dto.grade,
        unit: dto.unit,
        minPriceVnd: String(dto.minPriceVnd),
        maxPriceVnd: String(dto.maxPriceVnd),
        trend: dto.trend,
        effectiveWeek: dto.effectiveWeek,
        note: dto.note ?? null,
        updatedById: user.id,
        updatedAt: now,
      });
      const row = { id: identifiers[0]!.id as string };
      await this.history.record(manager, {
        entityType: 'wholesale_price_entry',
        entityId: row.id,
        from: null,
        to: dto.effectiveWeek,
        actorId: user.id,
        actorRole: user.role,
      });
      const [detail] = await this.entries(manager, (qb) => qb.where('e.id = :id', { id: row.id }));
      return detail!;
    });
  }

  async update(user: AuthUser, id: string, dto: SavePriceEntryDto) {
    if (BigInt(dto.maxPriceVnd) < BigInt(dto.minPriceVnd)) {
      throw invalid({ maxPriceVnd: ['Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.'] });
    }
    return this.database.transaction(async (manager) => {
      const existing = await manager.findOne(WholesalePriceEntry, {
        where: { id },
        select: { id: true, effectiveWeek: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!existing) throw notFound('Không tìm thấy dòng bảng giá.');
      if (!(await manager.existsBy(FlowerCategory, { id: dto.categoryId })))
        throw invalid({ categoryId: ['Loại hoa không tồn tại.'] });
      const now = this.clock.now();
      await manager.update(
        WholesalePriceEntry,
        { id },
        {
          categoryId: dto.categoryId,
          flowerLabel: dto.flowerLabel,
          grade: dto.grade,
          unit: dto.unit,
          minPriceVnd: String(dto.minPriceVnd),
          maxPriceVnd: String(dto.maxPriceVnd),
          trend: dto.trend,
          effectiveWeek: dto.effectiveWeek,
          note: dto.note ?? null,
          updatedById: user.id,
          updatedAt: now,
        },
      );
      await this.history.record(manager, {
        entityType: 'wholesale_price_entry',
        entityId: id,
        from: existing.effectiveWeek,
        to: dto.effectiveWeek,
        actorId: user.id,
        actorRole: user.role,
      });
      const [detail] = await this.entries(manager, (qb) => qb.where('e.id = :id', { id }));
      return detail!;
    });
  }

  async remove(user: AuthUser, id: string) {
    await this.database.transaction(async (manager) => {
      const existing = await manager.findOne(WholesalePriceEntry, {
        where: { id },
        select: { id: true, effectiveWeek: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!existing) throw notFound('Không tìm thấy dòng bảng giá.');
      await manager.delete(WholesalePriceEntry, { id });
      await this.history.record(manager, {
        entityType: 'wholesale_price_entry',
        entityId: id,
        from: existing.effectiveWeek,
        to: 'deleted',
        actorId: user.id,
        actorRole: user.role,
      });
    });
  }
}
