import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, type DataSource } from 'typeorm';
import { escapeLike } from '../../common/dto.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Account } from '../auth/account.entity.js';
import { Clock } from '../../common/clock.js';
import { COORDINATOR_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { deliveryTimeSlots } from '../quotations/rfq-lines.dto.js';
import { Batch } from '../traceability/traceability.entities.js';
import { deliveryOverdue, overdueCreatedBefore, promisedDeliveryEnd } from './retail-rules.js';
import { RetailOrder, RetailOrderItem, type RetailOrderStatus } from './retail.entities.js';
import { ADMIN_CANCEL } from './retail.service.js';

@Injectable()
export class RetailAdminService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
    private readonly clock: Clock,
  ) {}

  /** Mọi đơn lẻ, mới nhất trước; `q` khớp mã đơn, tên nhà vườn hoặc tên khách. Không trả địa chỉ hay mã giao. */
  async list(
    user: AuthUser,
    query: {
      issue?: 'missing' | 'overdue' | 'suspended' | 'revoked';
      status?: RetailOrderStatus;
      q?: string;
      page: number;
      pageSize: number;
    },
  ) {
    const coordinator = hasRole(user.role, COORDINATOR_ROLES);
    const manager = this.database.manager;
    const now = this.clock.now();
    const revoked = manager
      .createQueryBuilder(RetailOrderItem, 'item')
      .innerJoin(Batch, 'lot', 'lot.id = item.batchId')
      .select('item.retailOrderId', 'id')
      .distinct(true)
      .where("lot.status = 'revoked'");
    const qb = manager
      .createQueryBuilder(RetailOrder, 'o')
      .innerJoin(ArtisanProfile, 'f', 'f.id = o.artisanId')
      .innerJoin(Account, 'owner', 'owner.id = f.accountId');
    if (query.issue === 'missing')
      qb.andWhere("o.status = 'in_transit' AND o.reportedMissingAt IS NOT NULL");
    if (query.issue === 'suspended')
      qb.andWhere("(f.status <> 'active' OR owner.status <> 'active')").andWhere(
        'o.status IN (:...open)',
        { open: ADMIN_CANCEL },
      );
    if (query.issue === 'revoked')
      qb.andWhere(`o.id IN (${revoked.getQuery()})`).andWhere('o.status IN (:...open)', {
        open: ['pending_payment', ...ADMIN_CANCEL],
      });
    if (query.issue === 'overdue') {
      qb.andWhere("o.status = 'in_transit'");
      qb.andWhere(
        '(' +
          deliveryTimeSlots
            .map((slot, index) => {
              qb.setParameter('slot' + index, slot);
              qb.setParameter('before' + index, overdueCreatedBefore(now, slot));
              return `(o.timeSlot = :slot${index} AND o.createdAt < :before${index})`;
            })
            .join(' OR ') +
          ')',
      );
    }
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.q) {
      const like = (column: string) => this.dialect.accentInsensitiveLike(column, 'q');
      qb.innerJoin(Account, 'bu', 'bu.id = o.buyerId').andWhere(
        `(${like('o.code')} OR ${like('f.name')} OR ${like('bu.fullName')})`,
        {
          q: `%${escapeLike(query.q)}%`,
        },
      );
    }
    // Các phép nối đều nhiều-một nên `offset`/`limit` không lặp dòng.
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
    const [farms, buyers, affected] = rows.length
      ? await Promise.all([
          manager
            .createQueryBuilder(ArtisanProfile, 'f')
            .innerJoin(Account, 'owner', 'owner.id = f.accountId')
            .select('f.id', 'id')
            .addSelect('f.name', 'name')
            .addSelect('f.status', 'status')
            .addSelect('owner.status', 'ownerStatus')
            .where('f.id IN (:...ids)', { ids: rows.map((row) => row.artisanId) })
            .getRawMany<{ id: string; name: string; status: string; ownerStatus: string }>(),
          manager.find(Account, {
            select: { id: true, fullName: true },
            where: { id: In(rows.map((row) => row.buyerId)) },
          }),
          revoked
            .andWhere('item.retailOrderId IN (:...ids)', { ids: rows.map((row) => row.id) })
            .getRawMany<{ id: string }>(),
        ])
      : [[], [], []];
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
        version: row.version,
        expectedDeliveryEnd: promisedDeliveryEnd(row.createdAt, row.timeSlot).toISOString(),
        overdue: deliveryOverdue(row, now),
        suspended: farms.some(
          (f) => f.id === row.artisanId && (f.status !== 'active' || f.ownerStatus !== 'active'),
        ),
        batchRevoked: affected.some((item) => item.id === row.id),
        reportedMissingAt: row.reportedMissingAt,
        missingAcknowledgedAt: row.missingAcknowledgedAt,
        canAcknowledge:
          coordinator &&
          row.status === 'in_transit' &&
          !!row.reportedMissingAt &&
          !row.missingAcknowledgedAt,
        canCancel: coordinator && ADMIN_CANCEL.includes(row.status),
      })),
    };
  }
}
