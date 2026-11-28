import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { invalid, notFound } from '../../common/http.js';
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

  async list(query: PriceBoardQuery = {}) {
    const weeksRows = await this.database.query<{ effectiveWeek: string }[]>(
      'SELECT DISTINCT "effectiveWeek" FROM wholesale_price_entries ORDER BY "effectiveWeek" DESC LIMIT 12',
    );
    const weeks = weeksRows.map((w) => w.effectiveWeek);
    const selectedWeek = query.week || weeks[0] || null;
    if (!selectedWeek) {
      return { effectiveWeek: null, weeks: [], items: [] as PriceBoardEntry[] };
    }
    const args: unknown[] = [selectedWeek];
    let categoryFilter = '';
    if (query.category) {
      categoryFilter = ` AND c.slug = $${args.push(query.category)}`;
    }
    const items = await this.database.query<PriceBoardEntry[]>(
      `SELECT e.id, e."categoryId", c.slug AS "categorySlug", c.name AS "categoryName",
              e."flowerLabel", e.grade, e.unit, e."minPriceVnd", e."maxPriceVnd",
              e.trend, e."effectiveWeek", e.note, e."updatedAt"
       FROM wholesale_price_entries e
       JOIN flower_categories c ON c.id = e."categoryId"
       WHERE e."effectiveWeek" = $1 ${categoryFilter}
       ORDER BY c.name ASC, e."flowerLabel" ASC, e.grade ASC, e.id ASC`,
      args,
    );
    return { effectiveWeek: selectedWeek, weeks, items };
  }

  async create(user: AuthUser, dto: SavePriceEntryDto) {
    if (BigInt(dto.maxPriceVnd) < BigInt(dto.minPriceVnd)) {
      throw invalid({ maxPriceVnd: ['Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.'] });
    }
    return this.database.transaction(async (manager) => {
      const [cat] = await manager.query<{ id: string }[]>(
        'SELECT id FROM flower_categories WHERE id = $1',
        [dto.categoryId],
      );
      if (!cat) throw invalid({ categoryId: ['Loại hoa không tồn tại.'] });
      const now = this.clock.now();
      const [row] = await manager.query<{ id: string }[]>(
        `INSERT INTO wholesale_price_entries ("categoryId","flowerLabel",grade,unit,"minPriceVnd","maxPriceVnd",trend,"effectiveWeek",note,"updatedById","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [
          dto.categoryId,
          dto.flowerLabel,
          dto.grade,
          dto.unit,
          dto.minPriceVnd,
          dto.maxPriceVnd,
          dto.trend,
          dto.effectiveWeek,
          dto.note ?? null,
          user.id,
          now,
        ],
      );
      await this.history.record(manager, {
        entityType: 'wholesale_price_entry',
        entityId: row!.id,
        from: null,
        to: dto.effectiveWeek,
        actorId: user.id,
        actorRole: user.role,
      });
      const [detail] = await manager.query<PriceBoardEntry[]>(
        `SELECT e.id, e."categoryId", c.slug AS "categorySlug", c.name AS "categoryName",
                e."flowerLabel", e.grade, e.unit, e."minPriceVnd", e."maxPriceVnd",
                e.trend, e."effectiveWeek", e.note, e."updatedAt"
         FROM wholesale_price_entries e JOIN flower_categories c ON c.id = e."categoryId"
         WHERE e.id = $1`,
        [row!.id],
      );
      return detail!;
    });
  }

  async update(user: AuthUser, id: string, dto: SavePriceEntryDto) {
    if (BigInt(dto.maxPriceVnd) < BigInt(dto.minPriceVnd)) {
      throw invalid({ maxPriceVnd: ['Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.'] });
    }
    return this.database.transaction(async (manager) => {
      const [existing] = await manager.query<{ id: string; effectiveWeek: string }[]>(
        'SELECT id, "effectiveWeek" FROM wholesale_price_entries WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!existing) throw notFound('Không tìm thấy dòng bảng giá.');
      const [cat] = await manager.query<{ id: string }[]>(
        'SELECT id FROM flower_categories WHERE id = $1',
        [dto.categoryId],
      );
      if (!cat) throw invalid({ categoryId: ['Loại hoa không tồn tại.'] });
      const now = this.clock.now();
      await manager.query(
        `UPDATE wholesale_price_entries
         SET "categoryId"=$2,"flowerLabel"=$3,grade=$4,unit=$5,"minPriceVnd"=$6,"maxPriceVnd"=$7,
             trend=$8,"effectiveWeek"=$9,note=$10,"updatedById"=$11,"updatedAt"=$12
         WHERE id = $1`,
        [
          id,
          dto.categoryId,
          dto.flowerLabel,
          dto.grade,
          dto.unit,
          dto.minPriceVnd,
          dto.maxPriceVnd,
          dto.trend,
          dto.effectiveWeek,
          dto.note ?? null,
          user.id,
          now,
        ],
      );
      await this.history.record(manager, {
        entityType: 'wholesale_price_entry',
        entityId: id,
        from: existing.effectiveWeek,
        to: dto.effectiveWeek,
        actorId: user.id,
        actorRole: user.role,
      });
      const [detail] = await manager.query<PriceBoardEntry[]>(
        `SELECT e.id, e."categoryId", c.slug AS "categorySlug", c.name AS "categoryName",
                e."flowerLabel", e.grade, e.unit, e."minPriceVnd", e."maxPriceVnd",
                e.trend, e."effectiveWeek", e.note, e."updatedAt"
         FROM wholesale_price_entries e JOIN flower_categories c ON c.id = e."categoryId"
         WHERE e.id = $1`,
        [id],
      );
      return detail!;
    });
  }

  async remove(user: AuthUser, id: string) {
    await this.database.transaction(async (manager) => {
      const [existing] = await manager.query<{ id: string; effectiveWeek: string }[]>(
        'SELECT id, "effectiveWeek" FROM wholesale_price_entries WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!existing) throw notFound('Không tìm thấy dòng bảng giá.');
      await manager.query('DELETE FROM wholesale_price_entries WHERE id = $1', [id]);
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
