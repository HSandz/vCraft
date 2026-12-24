import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { escapeLike } from '../../common/dto.js';
import { HistoryService } from '../../common/history.js';
import { conflict, notFound } from '../../common/http.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { Account } from '../auth/account.entity.js';
import { AccountEvents } from '../auth/account-events.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { ArtisanRegistrationService } from './artisan-registration.service.js';
import { ArtisanViewService } from './artisan-views.service.js';
import { Certificate } from './certificate.entity.js';
import { FarmChangeRequest } from './farm-change-request.entity.js';

/** Thứ tự hàng chờ duyệt hồ sơ, dùng chung cho danh sách của BQL và bảng việc. */
export function artisanQueueOrder<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  alias: string,
): SelectQueryBuilder<T> {
  return qb.orderBy(`${alias}.updatedAt`, 'ASC').addOrderBy(`${alias}.id`, 'ASC');
}

/**
 * BQL kiểm duyệt nhà vườn (ADM-01): duyệt/từ chối hồ sơ (QT-HS-04), tạm ngưng và mở lại, xác thực chứng nhận,
 * duyệt yêu cầu thay đổi thông tin. Mọi quyết định chạy dưới khóa dòng hồ sơ và kiểm tra phiên bản (KT-07).
 */
@Injectable()
export class ArtisanModerationService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Certificate) private readonly certificates: Repository<Certificate>,
    @InjectRepository(FarmChangeRequest)
    private readonly changeRequests: Repository<FarmChangeRequest>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly events: AccountEvents,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly registration: ArtisanRegistrationService,
    private readonly views: ArtisanViewService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  async listForAdmin(query: { status?: string; q?: string; page: number; pageSize: number }) {
    const qb = this.profiles
      .createQueryBuilder('p')
      // Chỉ nối để lọc theo tài khoản; không addSelect lại `p.status` dưới bí danh khác vì TypeORM sẽ bỏ
      // trống thuộc tính `status` của thực thể (danh sách duyệt từng trả về hồ sơ thiếu trạng thái).
      .innerJoin(Account, 'a', 'a.id = p.accountId');
    if (query.q) {
      qb.andWhere(
        `(${['p.name', 'p.ownerName', 'a.email'].map((column) => this.dialect.accentInsensitiveLike(column, 'q')).join(' OR ')})`,
        {
          q: `%${escapeLike(query.q)}%`,
        },
      );
    }
    // Số hồ sơ theo trạng thái cho hàng chip: theo từ khóa đang tìm, không theo trạng thái đang chọn.
    const grouped: { status: string; count: string | number }[] = await qb
      .clone()
      .select('p.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('p.status')
      .getRawMany();
    const statusCounts = { pending: 0, active: 0, rejected: 0, suspended: 0 };
    for (const row of grouped) {
      statusCounts[row.status as keyof typeof statusCounts] = Number(row.count);
    }
    if (query.status) qb.andWhere('p.status = :status', { status: query.status });
    // Hồ sơ chờ duyệt lâu nhất lên đầu để xử lý theo thứ tự.
    artisanQueueOrder(qb, 'p')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize);
    const [rows, total] = await qb.getManyAndCount();
    const accounts = await this.accounts.findBy({ id: In(rows.map((r) => r.accountId)) });
    return {
      total,
      statusCounts,
      items: rows.map((p) => {
        const account = accounts.find((a) => a.id === p.accountId)!;
        return {
          id: p.id,
          name: p.name,
          ownerName: p.ownerName,
          email: account.email,
          status: p.status,
          statusReason: p.statusReason,
          accountStatus: account.status,
          version: p.version,
          submittedAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
          outsideArea: p.outsideArea,
        };
      }),
    };
  }

  async detailForAdmin(id: string) {
    const profile = await this.profiles.findOneBy({ id });
    if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
    const account = await this.accounts.findOneByOrFail({ id: profile.accountId });
    const view = await this.views.ownerView(
      {
        id: account.id,
        role: account.role,
        status: account.status,
        email: account.email,
        emailVerifiedAt: account.emailVerifiedAt,
        fullName: account.fullName,
        phone: account.phone,
        organization: account.organization,
        statusReason: account.statusReason,
        farm: null,
        sessionId: '',
      },
      profile,
    );
    return {
      ...view,
      email: account.email,
      accountId: account.id,
      history: (await this.history.list(this.dataSource.manager, 'artisan', profile.id)).map(
        (h) => ({
          from: h.fromStatus,
          to: h.toStatus,
          reason: h.reason,
          at: h.createdAt.toISOString(),
        }),
      ),
    };
  }

  /**
   * Duyệt hoặc từ chối trong một giao dịch, dưới khóa dòng hồ sơ (KT-07, QT-HS-04).
   * Quyết định chỉ có hiệu lực khi hồ sơ vẫn Chờ duyệt và còn đúng phiên bản BQL đã xem.
   */
  async decide(
    id: string,
    adminId: string,
    version: number,
    decision: { approve: true } | { reason: string },
  ) {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
      if (profile.status !== 'pending') {
        throw conflict(
          'Hồ sơ này đã được xử lý hoặc không còn ở trạng thái Chờ duyệt.',
          'ALREADY_DECIDED',
          { status: profile.status, version: profile.version },
        );
      }
      if (profile.version !== version) {
        throw conflict(
          'Hộ vừa cập nhật hồ sơ. Vui lòng xem lại bản mới nhất trước khi quyết định.',
          'PROFILE_CHANGED',
          { status: profile.status, version: profile.version },
        );
      }
      const approve = 'approve' in decision;
      profile.status = approve ? 'active' : 'rejected';
      profile.statusReason = approve ? null : decision.reason;
      profile.reviewedBy = adminId;
      profile.reviewedAt = this.clock.now();
      profile.reviewReason = approve ? null : decision.reason;
      await manager.getRepository(ArtisanProfile).save(profile);
      await this.history.record(manager, {
        entityType: 'artisan',
        entityId: profile.id,
        from: 'pending',
        to: profile.status,
        actorId: adminId,
        reason: approve ? null : decision.reason,
      });
      await this.notifications.notify(manager, [profile.accountId], {
        type: approve ? 'artisan.approved' : 'artisan.rejected',
        title: approve ? 'Hồ sơ nhà vườn đã được duyệt' : 'Hồ sơ nhà vườn chưa được duyệt',
        body: approve ? 'Hãy hoàn thiện hồ sơ công khai để lên bản đồ.' : decision.reason,
        link: '/quan-ly/ho-so',
      });
    });
    return this.detailForAdmin(id);
  }

  /**
   * BQL tạm ngưng nhà vườn: chỉ đổi trạng thái nhà vườn, chủ vẫn đăng nhập và mua hàng. Phát sự kiện để
   * module báo giá cho hết hiệu lực các chào giá đang nộp.
   */
  async suspendFarm(id: string, adminId: string, reason: string) {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
      if (profile.status !== 'active') {
        throw conflict('Chỉ tạm ngưng được nhà vườn đang Hoạt động.', 'CONFLICT', {
          status: profile.status,
        });
      }
      profile.status = 'suspended';
      profile.statusReason = reason;
      await manager.getRepository(ArtisanProfile).save(profile);
      await this.history.record(manager, {
        entityType: 'artisan',
        entityId: profile.id,
        from: 'active',
        to: 'suspended',
        actorId: adminId,
        reason,
      });
      await this.events.emitFarmSuspended(manager, profile, reason);
      await this.notifications.notify(manager, [profile.accountId], {
        type: 'artisan.suspended',
        title: 'Nhà vườn của bạn bị tạm ngưng',
        body: reason,
        link: '/quan-ly/ho-so',
      });
    });
    return this.detailForAdmin(id);
  }

  async unsuspendFarm(id: string, adminId: string) {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
      if (profile.status !== 'suspended') {
        throw conflict('Nhà vườn không ở trạng thái tạm ngưng.', 'CONFLICT', {
          status: profile.status,
        });
      }
      profile.status = 'active';
      profile.statusReason = null;
      await manager.getRepository(ArtisanProfile).save(profile);
      await this.history.record(manager, {
        entityType: 'artisan',
        entityId: profile.id,
        from: 'suspended',
        to: 'active',
        actorId: adminId,
      });
      await this.notifications.notify(manager, [profile.accountId], {
        type: 'artisan.unsuspended',
        title: 'Nhà vườn của bạn đã được mở lại',
        link: '/quan-ly/ho-so',
      });
    });
    return this.detailForAdmin(id);
  }

  async verifyCertificate(id: string, verified: boolean) {
    const cert = await this.certificates.findOneBy({ id });
    if (!cert) throw notFound('Không tìm thấy chứng nhận.');
    cert.verified = verified;
    await this.certificates.save(cert);
    return { id: cert.id, verified };
  }

  async listChangeRequests(query: { status: 'pending' | 'approved' | 'rejected'; page: number }) {
    const [rows, total] = await this.changeRequests.findAndCount({
      where: { status: query.status },
      order: { createdAt: query.status === 'pending' ? 'ASC' : 'DESC', id: 'ASC' },
      skip: (query.page - 1) * 20,
      take: 20,
    });
    const profiles = rows.length
      ? await this.profiles.findBy({ id: In([...new Set(rows.map((r) => r.artisanId))]) })
      : [];
    return {
      total,
      items: rows.map((r) =>
        this.views.changeRequestView(
          r,
          profiles.find((p) => p.id === r.artisanId),
        ),
      ),
    };
  }

  async decideChangeRequest(
    id: string,
    adminId: string,
    version: number,
    decision: { approve: true } | { reason: string },
  ) {
    const artisanId = await this.dataSource.transaction(async (manager) => {
      const req = await manager
        .getRepository(FarmChangeRequest)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!req) throw notFound('Không tìm thấy yêu cầu thay đổi.');
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOneOrFail({ where: { id: req.artisanId }, lock: { mode: 'pessimistic_write' } });
      if (req.status !== 'pending') {
        throw conflict(
          'Yêu cầu thay đổi này đã được xử lý.',
          'ALREADY_DECIDED',
          this.views.changeRequestView(req, profile),
        );
      }
      if (req.version !== version) {
        throw conflict(
          'Nhà vườn vừa cập nhật yêu cầu thay đổi. Vui lòng xem lại bản mới nhất.',
          'CHANGE_REQUEST_CHANGED',
          this.views.changeRequestView(req, profile),
        );
      }
      const approve = 'approve' in decision;
      const now = this.clock.now();
      req.status = approve ? 'approved' : 'rejected';
      req.reviewedById = adminId;
      req.reviewedAt = now;
      req.reviewReason = approve ? null : decision.reason;
      req.version += 1;
      await manager.getRepository(FarmChangeRequest).save(req);

      if (approve) {
        const p = req.payloadJson;
        if (p.name !== undefined) profile.name = p.name;
        if (p.address !== undefined) profile.address = p.address;
        if (p.lat !== undefined) profile.lat = p.lat;
        if (p.lng !== undefined) profile.lng = p.lng;
        if (p.outsideArea !== undefined) profile.outsideArea = p.outsideArea;
        if (p.bankCode !== undefined) profile.bankCode = p.bankCode;
        if (p.bankAccountNumber !== undefined) profile.bankAccountNumber = p.bankAccountNumber;
        if (p.bankAccountHolder !== undefined) profile.bankAccountHolder = p.bankAccountHolder;
        profile.version += 1;
        await manager.getRepository(ArtisanProfile).save(profile);
      }

      await this.history.record(manager, {
        entityType: 'farm_change_request',
        entityId: req.id,
        from: 'pending',
        to: req.status,
        actorId: adminId,
        reason: approve ? null : decision.reason,
      });
      await this.notifications.notify(manager, [profile.accountId], {
        type: approve ? 'artisan.change_approved' : 'artisan.change_rejected',
        title: approve
          ? 'Yêu cầu cập nhật thông tin nhà vườn đã được duyệt'
          : 'Yêu cầu cập nhật thông tin nhà vườn chưa được duyệt',
        body: approve ? 'Thông tin mới đã được áp dụng lên hồ sơ.' : decision.reason,
        link: '/quan-ly/ho-so',
      });
      return profile.id;
    });
    await this.registration.refreshReadiness(artisanId);
    const updated = await this.changeRequests.findOneByOrFail({ id });
    const profile = await this.profiles.findOneByOrFail({ id: artisanId });
    return this.views.changeRequestView(updated, profile);
  }
}
