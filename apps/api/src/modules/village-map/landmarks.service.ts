import { MODERATOR_ROLES, hasRole } from '../auth/admin-roles.js';
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import type { DataSource, Repository } from 'typeorm';
import { conflict, forbidden, notFound } from '../../common/http.js';
import { HistoryService } from '../../common/history.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isOutsideVillage } from '../artisans/profile-rules.js';
import { MediaService } from '../media/media.service.js';
import { LANDMARK_KIND_LABELS, VillageLandmark } from './landmark.entity.js';
import type { LandmarkStatus } from './landmark.entity.js';
import type { LandmarkDto, UpdateLandmarkDto } from './village-map.dto.js';

export const LANDMARK_OWNER = 'village-landmark';

/**
 * Điểm chung của làng do BQL quản lý (QT-BD-10): tạo, sửa, ẩn/hiện, xóa. Mọi lệnh ghi khóa dòng điểm trong
 * giao dịch rồi kiểm tra phiên bản; hai BQL sửa cùng một điểm thì một thắng, một nhận 409 kèm dữ liệu mới.
 * Điểm Ẩn không xuất hiện ở API công khai.
 */
@Injectable()
export class LandmarksService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(VillageLandmark) private readonly landmarks: Repository<VillageLandmark>,
    private readonly media: MediaService,
    private readonly history: HistoryService,
  ) {
    this.media.register({
      type: LANDMARK_OWNER,
      maxImages: 1,
      visibility: 'public',
      assertManage: async (user, ownerId) => {
        if (!hasRole(user.role, MODERATOR_ROLES)) throw forbidden();
        if (!(await this.landmarks.existsBy({ id: ownerId })))
          throw notFound('Không tìm thấy điểm.');
      },
    });
  }

  private async view(rows: VillageLandmark[], admin: boolean) {
    const images = await this.media.forOwners(
      LANDMARK_OWNER,
      rows.map((r) => r.id),
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      kindLabel: LANDMARK_KIND_LABELS[r.kind],
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      hours: r.hours,
      image: images.get(r.id)?.[0] ?? null,
      // Điểm minh họa của bộ demo cần kiểm chứng với thực tế (QĐ-15).
      demo: r.isDemo,
      ...(admin
        ? {
            status: r.status,
            version: r.version,
            outsideArea: r.outsideArea,
            updatedAt: r.updatedAt.toISOString(),
          }
        : {}),
    }));
  }

  /** Điểm đang Hiển thị, cho bản đồ công khai. */
  async publicList() {
    const rows = await this.landmarks.find({
      where: { status: 'visible' },
      order: { name: 'ASC' },
    });
    return { items: await this.view(rows, false) };
  }

  async adminList() {
    const rows = await this.landmarks.find({ order: { name: 'ASC' } });
    return { items: await this.view(rows, true) };
  }

  /** QT-BD-02: vị trí ngoài khu vực cần BQL xác nhận lại trước khi lưu. */
  private assertLocation(dto: LandmarkDto): boolean {
    const outside = isOutsideVillage(dto.lat, dto.lng);
    if (outside && dto.confirmOutside !== true) {
      throw conflict(
        'Vị trí này nằm ngoài khu vực làng hoa Tây Tựu. Hãy kiểm tra lại, hoặc xác nhận nếu điểm này đúng ở đây.',
        'LOCATION_OUTSIDE_AREA',
        { lat: dto.lat, lng: dto.lng },
      );
    }
    return outside;
  }

  private fields(dto: LandmarkDto, outside: boolean) {
    return {
      name: dto.name,
      kind: dto.kind,
      description: dto.description,
      lat: Math.round(dto.lat * 1e6) / 1e6,
      lng: Math.round(dto.lng * 1e6) / 1e6,
      outsideArea: outside,
      hours: dto.hours ?? null,
    };
  }

  async create(admin: AuthUser, dto: LandmarkDto) {
    const outside = this.assertLocation(dto);
    const created = await this.dataSource.transaction(async (manager) => {
      const row = await manager.getRepository(VillageLandmark).save(
        manager.getRepository(VillageLandmark).create({
          ...this.fields(dto, outside),
          status: 'visible',
        }),
      );
      await this.history.record(manager, {
        entityType: 'landmark',
        entityId: row.id,
        from: null,
        to: 'visible',
        actorId: admin.id,
      });
      return row;
    });
    return (await this.view([created], true))[0];
  }

  /** Khóa dòng, kiểm tra phiên bản rồi chạy lệnh; lệch phiên bản trả 409 kèm dữ liệu hiện tại. */
  private async withLandmark<T>(
    id: string,
    version: number,
    run: (row: VillageLandmark, manager: DataSource['manager']) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      const row = await manager
        .getRepository(VillageLandmark)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!row) throw notFound('Không tìm thấy điểm.');
      if (row.version !== version) {
        throw conflict(
          'Điểm này đã được thay đổi ở nơi khác. Vui lòng tải lại.',
          'LANDMARK_CHANGED',
          (await this.view([row], true))[0],
        );
      }
      return run(row, manager);
    });
  }

  async update(admin: AuthUser, id: string, dto: UpdateLandmarkDto) {
    const outside = this.assertLocation(dto);
    const updated = await this.withLandmark(id, dto.version, async (row, manager) => {
      Object.assign(row, this.fields(dto, outside));
      if (dto.verified === true) row.isDemo = false;
      row.version += 1;
      return manager.getRepository(VillageLandmark).save(row);
    });
    void admin;
    return (await this.view([updated], true))[0];
  }

  async setStatus(admin: AuthUser, id: string, version: number, to: LandmarkStatus) {
    const updated = await this.withLandmark(id, version, async (row, manager) => {
      if (row.status === to) {
        throw conflict(
          to === 'hidden' ? 'Điểm này đã được ẩn.' : 'Điểm này đang hiển thị.',
          'CONFLICT',
          (await this.view([row], true))[0],
        );
      }
      const from = row.status;
      row.status = to;
      row.version += 1;
      await manager.getRepository(VillageLandmark).save(row);
      await this.history.record(manager, {
        entityType: 'landmark',
        entityId: row.id,
        from,
        to,
        actorId: admin.id,
      });
      return row;
    });
    return (await this.view([updated], true))[0];
  }

  async remove(id: string, version: number): Promise<void> {
    const removedIds = await this.withLandmark(id, version, async (row, manager) => {
      const ids = await this.media.removeAll(manager, LANDMARK_OWNER, row.id);
      await manager.getRepository(VillageLandmark).delete({ id: row.id });
      return ids;
    });
    await this.media.purgeFiles(removedIds);
  }
}
