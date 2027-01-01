import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { Repository } from 'typeorm';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { applyGardenFilters } from '../artisans/garden-filters.js';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { conflict, forbidden, invalid } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { activeFarmSql } from '../artisans/farm-access.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import type { VisitDay } from '../artisans/artisan-profile.entity.js';
import { ArtisansService } from '../artisans/artisans.service.js';
import { isOutsideVillage, VILLAGE_CENTER } from '../artisans/profile-rules.js';
import { FlowerCategory } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';
import { TourExperience, TourSlot } from '../tourism/tourism.entities.js';
import { fitsVisit, normalizeVisitDate, vnSlotTimestamp } from '../tourism/tourism-rules.js';
import type { LocationDto, VisitDto } from './village-map.dto.js';
import { isValidTime, visitStatus } from './visit-status.js';

@Injectable()
export class VillageMapService {
  constructor(
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    private readonly artisans: ArtisansService,
    private readonly media: MediaService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  /**
   * Dữ liệu ghim: đúng các nhà vườn có hồ sơ công khai và tài khoản Hoạt động (NT-MAP-01-1, NT-MAP-01-5).
   * Trạng thái tham quan tính tại thời điểm xem theo giờ Việt Nam, không lưu (QT-BD-04).
   */
  async pins(category?: string, month?: number) {
    const qb = this.profiles
      .createQueryBuilder('p')
      .innerJoin(Account, 'a', 'a.id = p.accountId')
      .where(activeFarmSql('p', 'a'))
      .andWhere('p.publicReady = :ready', { ready: true })
      .andWhere('p.lat IS NOT NULL')
      .andWhere('p.lng IS NOT NULL');
    applyGardenFilters(qb, this.dialect, { category, month });
    const rows = await qb.orderBy('p.name', 'ASC').getMany();
    const ids = rows.map((r) => r.id);
    const accountIds = [...new Set(rows.map((r) => r.accountId))];
    const now = this.clock.now();
    const today = vnDate(now);
    const [avatars, gardens, accounts, cats, experiences] = await Promise.all([
      this.media.forOwners('artisan-avatar', ids),
      this.media.forOwners('artisan-garden', ids),
      accountIds.length
        ? this.profiles.manager.getRepository(Account).findBy({ id: In(accountIds) })
        : Promise.resolve([]),
      this.categories.findBy({ id: In(rows.map((r) => r.mainCategoryId)) }),
      ids.length
        ? this.profiles.manager.getRepository(TourExperience).find({
            select: {
              id: true,
              artisanId: true,
              slug: true,
              title: true,
              type: true,
              durationMinutes: true,
              pricePerGuestVnd: true,
            },
            where: { artisanId: In(ids), status: 'active' },
            order: { createdAt: 'DESC', id: 'ASC' },
          })
        : Promise.resolve([]),
    ]);
    const expIds = experiences.map((e) => e.id);
    const rawSlots = expIds.length
      ? await this.profiles.manager
          .getRepository(TourSlot)
          .createQueryBuilder('s')
          .where('s.experienceId IN (:...expIds)', { expIds })
          .andWhere("s.status = 'open'")
          .andWhere('s.visitDate >= :today', { today })
          .andWhere('s.bookedGuests < s.maxGuests')
          .orderBy('s.visitDate', 'ASC')
          .addOrderBy('s.startTime', 'ASC')
          .addOrderBy('s.id', 'ASC')
          .getMany()
      : [];
    const nextSlotByExp = new Map<
      string,
      { visitDate: string; startTime: string; endTime: string; spotsLeft: number }
    >();
    const durations = new Map(experiences.map((e) => [e.id, e.durationMinutes]));
    for (const slot of rawSlots) {
      const minutes = durations.get(slot.experienceId);
      if (!minutes || !fitsVisit(slot, minutes) || nextSlotByExp.has(slot.experienceId)) continue;
      const visitDate = normalizeVisitDate(slot.visitDate);
      if (vnSlotTimestamp(visitDate, slot.startTime) <= now) continue;
      nextSlotByExp.set(slot.experienceId, {
        visitDate,
        startTime: slot.startTime,
        endTime: slot.endTime,
        spotsLeft: Math.max(0, slot.maxGuests - slot.bookedGuests),
      });
    }
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    return {
      center: VILLAGE_CENTER,
      items: rows.map((p) => {
        const account = accountById.get(p.accountId);
        const phone =
          p.showPhone && account?.phone
            ? account.email.endsWith('@demo.vbloom.example')
              ? `09xx xxx ${account.phone.slice(-3)}`
              : account.phone
            : null;
        return {
          slug: p.slug,
          name: p.name,
          address: p.address,
          lat: p.lat,
          lng: p.lng,
          avatar: avatars.get(p.id)?.[0] ?? null,
          cover: gardens.get(p.id)?.[0] ?? avatars.get(p.id)?.[0] ?? null,
          phone,
          mainCategory: cats.find((c) => c.id === p.mainCategoryId)?.name ?? null,
          activities: p.visitActivities ?? [],
          notes: p.visitNotes,
          visit: visitStatus(p, now),
          experiences: experiences
            .filter((e) => e.artisanId === p.id)
            .map(({ id, slug, title, type, durationMinutes, pricePerGuestVnd }) => ({
              id,
              slug,
              title,
              type,
              durationMinutes,
              pricePerGuestVnd,
              nextSlot: nextSlotByExp.get(id) ?? null,
            })),
        };
      }),
    };
  }

  private async mine(user: AuthUser): Promise<ArtisanProfile> {
    const profile = await this.profiles.findOneBy({ accountId: user.id });
    if (!profile) throw forbidden();
    return profile;
  }

  async setLocation(user: AuthUser, dto: LocationDto) {
    const profile = await this.mine(user);
    const outside = isOutsideVillage(dto.lat, dto.lng);
    if (outside && dto.confirmOutside !== true) {
      throw conflict(
        'Vị trí này nằm ngoài khu vực làng hoa Tây Tựu. Hãy kiểm tra lại, hoặc xác nhận nếu vườn của bạn đúng ở đây.',
        'LOCATION_OUTSIDE_AREA',
        { lat: dto.lat, lng: dto.lng },
      );
    }
    const lat = Math.round(dto.lat * 1e6) / 1e6;
    const lng = Math.round(dto.lng * 1e6) / 1e6;
    // Lần đầu ghim vị trí để hoàn thiện hồ sơ công khai thì lưu ngay; sửa tọa độ khi đã có ghim thì gửi BQL duyệt (FR-FARM-04).
    if (profile.lat !== null || profile.lng !== null) {
      return this.artisans.queueLocationChange(user, lat, lng, outside);
    }
    profile.lat = lat;
    profile.lng = lng;
    // Vị trí ngoài khu vực được đánh dấu để BQL kiểm tra (QT-BD-02).
    profile.outsideArea = outside;
    await this.profiles.save(profile);
    await this.artisans.refreshReadiness(profile.id);
    return this.artisans.getMine(user);
  }

  private validateSchedule(schedule: VisitDto['schedule']): (VisitDay | null)[] {
    const errors: Record<string, string[]> = {};
    const clean = schedule.map((day, i) => {
      if (day === null) return null;
      if (
        typeof day !== 'object' ||
        typeof day.open !== 'string' ||
        typeof day.close !== 'string'
      ) {
        errors[`schedule.${i}.open`] = ['Giờ mở cửa không hợp lệ.'];
        return null;
      }
      if (!isValidTime(day.open))
        errors[`schedule.${i}.open`] = ['Giờ mở cửa không hợp lệ (HH:MM).'];
      if (!isValidTime(day.close))
        errors[`schedule.${i}.close`] = ['Giờ đóng cửa không hợp lệ (HH:MM).'];
      else if (isValidTime(day.open) && day.close <= day.open) {
        errors[`schedule.${i}.close`] = ['Giờ đóng cửa phải sau giờ mở cửa.'];
      }
      return { open: day.open, close: day.close };
    });
    if (Object.keys(errors).length > 0) throw invalid(errors);
    return clean;
  }

  async setVisit(user: AuthUser, dto: VisitDto) {
    const profile = await this.mine(user);
    const schedule = this.validateSchedule(dto.schedule);
    if (dto.enabled && schedule.every((d) => d === null)) {
      throw invalid({ schedule: ['Hãy khai báo giờ mở cửa cho ít nhất một ngày.'] });
    }
    Object.assign(profile, {
      visitEnabled: dto.enabled,
      visitSchedule: schedule,
      visitActivities: dto.activities,
      visitFee: dto.fee ?? null,
      visitNotes: dto.notes ?? null,
      visitPaused: dto.paused,
      visitPausedReason: dto.paused ? (dto.pausedReason ?? null) : null,
      visitReopenOn: dto.paused ? (dto.reopenOn ?? null) : null,
    });
    await this.profiles.save(profile);
    return this.artisans.getMine(user);
  }
}
