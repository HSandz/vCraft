import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, type DataSource } from 'typeorm';
import { escapeLike } from '../../common/dto.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Account } from '../auth/account.entity.js';
import { RetailOrder, type RetailOrderStatus } from './retail.entities.js';

@Injectable()
export class RetailAdminService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  /** Mọi đơn lẻ, mới nhất trước; `q` khớp mã đơn, tên nhà vườn hoặc tên khách. Không trả địa chỉ hay mã giao. */
  async list(query: { status?: RetailOrderStatus; q?: string; page: number; pageSize: number }) {
    const manager = this.database.manager;
    const qb = manager.createQueryBuilder(RetailOrder, 'o');
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.q) {
      const like = (column: string) => this.dialect.accentInsensitiveLike(column, 'q');
      qb.innerJoin(ArtisanProfile, 'f', 'f.id = o.artisanId')
        .innerJoin(Account, 'bu', 'bu.id = o.buyerId')
        .andWhere(`(${like('o.code')} OR ${like('f.name')} OR ${like('bu.fullName')})`, {
          q: `%${escapeLike(query.q)}%`,
        });
    }
    // Hai phép nối đều nhiều-một nên `offset`/`limit` không lặp dòng.
    const [rows, total] = await Promise.all([
      qb
        .clone()
        .orderBy('o.createdAt', 'DESC')
        .addOrderBy('o.id', 'DESC')
        .offset((query.page - 1) * query.pageSize)
        .limit(query.pageSize)
        .getMany(),
      qb.getCount(),
    ]);
    const [farms, buyers] = await Promise.all([
      manager.findBy(ArtisanProfile, { id: In(rows.map((row) => row.artisanId)) }),
      manager.findBy(Account, { id: In(rows.map((row) => row.buyerId)) }),
    ]);
    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        code: row.code,
        farmName: farms.find((farm) => farm.id === row.artisanId)?.name ?? '',
        buyerName: buyers.find((buyer) => buyer.id === row.buyerId)?.fullName ?? '',
        totalVnd: row.totalVnd,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }
}
