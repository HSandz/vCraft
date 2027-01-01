import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';

import type { DataSource, Repository } from 'typeorm';

import { addDays, vnDate } from '../../common/dates.js';
import { Account } from '../auth/account.entity.js';

import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { activeFarmSql } from '../artisans/farm-access.js';

import { MediaService } from '../media/media.service.js';
import type { MediaView } from '../media/media.service.js';
import { visitStatus } from '../village-map/visit-status.js';
import { Batch, Milestone } from '../traceability/traceability.entities.js';
import { TourExperience, TourSlot } from '../tourism/tourism.entities.js';

import { Review } from '../reviews/review.entities.js';
import { fitsVisit, normalizeVisitDate, vnSlotTimestamp } from '../tourism/tourism-rules.js';
import { Product } from './catalog.entities.js';

import { PUBLIC_BATCH_STATUSES, visibleProductsQuery } from './catalog-queries.js';

/** Các khối của trang chủ: trải nghiệm tham quan, khoảnh khắc từ nhật ký, đánh giá, tình trạng ruộng hoa. */
@Injectable()
export class CatalogHomeSectionsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    private readonly media: MediaService,
  ) {}

  async homeExperiences(now: Date) {
    const rows = await this.dataSource
      .getRepository(TourExperience)
      .createQueryBuilder('e')
      .innerJoin(ArtisanProfile, 'f', 'f.id = e.artisanId')
      .innerJoin(Account, 'a', 'a.id = f.accountId')
      .select('e.id', 'id')
      .addSelect('e.slug', 'slug')
      .addSelect('e.title', 'title')
      .addSelect('e.type', 'type')
      .addSelect('e.durationMinutes', 'durationMinutes')
      .addSelect('e.pricePerGuestVnd', 'pricePerGuestVnd')
      .addSelect('e.artisanId', 'artisanId')
      .addSelect('f.name', 'farmName')
      .addSelect('f.slug', 'farmSlug')
      .where("e.status = 'active'")
      .andWhere(activeFarmSql('f', 'a'))
      .andWhere('f.publicReady = true')
      .orderBy('e.createdAt', 'DESC')
      .addOrderBy('e.id', 'ASC')
      .limit(4)
      .getRawMany<{
        id: string;
        slug: string;
        title: string;
        type: string;
        durationMinutes: number;
        pricePerGuestVnd: string;
        artisanId: string;
        farmName: string;
        farmSlug: string;
      }>();
    if (!rows.length) return [];
    const expIds = rows.map((r) => r.id);
    const artisanIds = [...new Set(rows.map((r) => r.artisanId))];
    const today = vnDate(now);
    const [tourPhotos, gardenPhotos, rawSlots] = await Promise.all([
      this.media.forOwners('tour-experience', expIds),
      this.media.forOwners('artisan-garden', artisanIds),
      this.dataSource
        .getRepository(TourSlot)
        .createQueryBuilder('s')
        .where('s.experienceId IN (:...expIds)', { expIds })
        .andWhere("s.status = 'open'")
        .andWhere('s.visitDate >= :today', { today })
        .andWhere('s.bookedGuests < s.maxGuests')
        .orderBy('s.visitDate', 'ASC')
        .addOrderBy('s.startTime', 'ASC')
        .addOrderBy('s.id', 'ASC')
        .getMany(),
    ]);
    const nextSlotByExp = new Map<
      string,
      { visitDate: string; startTime: string; endTime: string; spotsLeft: number }
    >();
    for (const slot of rawSlots) {
      if (nextSlotByExp.has(slot.experienceId)) continue;
      const visitDate = normalizeVisitDate(slot.visitDate);
      const experience = rows.find((row) => row.id === slot.experienceId);
      if (
        !experience ||
        !fitsVisit(slot, experience.durationMinutes) ||
        vnSlotTimestamp(visitDate, slot.startTime) <= now
      )
        continue;
      nextSlotByExp.set(slot.experienceId, {
        visitDate,
        startTime: slot.startTime,
        endTime: slot.endTime,
        spotsLeft: Math.max(0, slot.maxGuests - slot.bookedGuests),
      });
    }
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      type: row.type,
      durationMinutes: row.durationMinutes,
      pricePerGuestVnd: row.pricePerGuestVnd,
      farmName: row.farmName,
      farmSlug: row.farmSlug,
      cover: tourPhotos.get(row.id)?.[0] ?? gardenPhotos.get(row.artisanId)?.[0] ?? null,
      nextSlot: nextSlotByExp.get(row.id) ?? null,
    }));
  }

  async homeMoments(now: Date, excludeMediaIds: Set<string>) {
    const today = vnDate(now);
    const milestones = await this.dataSource
      .getRepository(Milestone)
      .createQueryBuilder('m')
      .innerJoin(Batch, 'b', 'b.id = m.batchId')
      .innerJoin(Product, 'pr', 'pr.id = b.productId')
      .innerJoin(ArtisanProfile, 'ap', 'ap.id = b.artisanId')
      .innerJoin(Account, 'ac', 'ac.id = ap.accountId')
      .where('b.status IN (:...statuses)', { statuses: PUBLIC_BATCH_STATUSES })
      .andWhere("pr.status = 'visible'")
      .andWhere(activeFarmSql('ap', 'ac'))
      .andWhere('ap.publicReady = :ready', { ready: true })
      .andWhere('b.startDate <= :today AND m.doneOn <= :today AND pr.artisanId = b.artisanId', {
        today,
      })
      .select([
        'm.id AS id',
        'm.stage AS stage',
        'CAST(m.doneOn AS VARCHAR) AS "doneOn"',
        'b.code AS "batchCode"',
        'ap.name AS "artisanName"',
        'ap.slug AS "artisanSlug"',
      ])
      .orderBy('m.doneOn', 'DESC')
      .addOrderBy('m.createdAt', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .limit(40)
      .getRawMany<{
        id: string;
        stage: string;
        doneOn: string;
        batchCode: string;
        artisanName: string;
        artisanSlug: string;
      }>();
    if (!milestones.length) return [];
    const milestoneImages = await this.media.forOwners(
      'milestone',
      milestones.map((m) => m.id),
    );
    const picked: {
      id: string;
      caption: string;
      doneOn: string;
      stage: string;
      batchCode: string;
      artisanName: string;
      artisanSlug: string;
      media: MediaView;
    }[] = [];
    const seenBatches = new Set<string>();
    const seenImages = new Set<string>(excludeMediaIds);
    for (const m of milestones) {
      if (picked.length >= 8) break;
      if (seenBatches.has(m.batchCode)) continue;
      const imgs = milestoneImages.get(m.id);
      const img = imgs?.find((item) => !seenImages.has(item.id));
      if (!img) continue;
      seenBatches.add(m.batchCode);
      seenImages.add(img.id);
      picked.push({
        id: img.id,
        caption: `${m.stage} · ${m.artisanName}`,
        stage: m.stage,
        doneOn: m.doneOn,
        batchCode: m.batchCode,
        artisanName: m.artisanName,
        artisanSlug: m.artisanSlug,
        media: img,
      });
    }
    return picked;
  }

  async homeReviews() {
    const rows = await this.dataSource
      .getRepository(Review)
      .createQueryBuilder('r')
      .innerJoin(ArtisanProfile, 'ap', 'ap.id = r.artisanId')
      .innerJoin(Account, 'fa', 'fa.id = ap.accountId')
      .innerJoin(Account, 'ba', 'ba.id = r.buyerId')
      .where("r.status = 'published'")
      .andWhere(activeFarmSql('ap', 'fa'))
      .andWhere('ap.publicReady = :ready', { ready: true })
      .andWhere('r.comment IS NOT NULL AND LENGTH(TRIM(r.comment)) > 0')
      .select([
        'r.id AS id',
        'r.overallRating AS "overallRating"',
        'r.comment AS comment',
        'r.createdAt AS "createdAt"',
        'ap.slug AS "artisanSlug"',
        'ap.name AS "artisanName"',
        'ba.fullName AS "buyerName"',
      ])
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id', 'DESC')
      // `take` không giới hạn truy vấn thô (getRawMany); phải dùng `limit`.
      .limit(24)
      .getRawMany<{
        id: string;
        overallRating: number | string;
        comment: string;
        createdAt: Date | string;
        artisanSlug: string;
        artisanName: string;
        buyerName: string;
      }>();
    // Ưu tiên chọn đa dạng người mua và nhà vườn lên trước để băng nhận xét trang chủ không lặp cùng một tên cạnh nhau.
    const picked: typeof rows = [];
    const seenBuyers = new Set<string>();
    const seenFarms = new Set<string>();
    const rest: typeof rows = [];
    for (const row of rows) {
      if (!seenBuyers.has(row.buyerName) && !seenFarms.has(row.artisanSlug)) {
        picked.push(row);
        seenBuyers.add(row.buyerName);
        seenFarms.add(row.artisanSlug);
      } else {
        rest.push(row);
      }
      if (picked.length >= 12) break;
    }
    for (const row of rest) {
      if (picked.length >= 12) break;
      if (!seenBuyers.has(row.buyerName)) {
        picked.push(row);
        seenBuyers.add(row.buyerName);
      }
    }
    for (const row of rest) {
      if (picked.length >= 12) break;
      if (!picked.includes(row)) picked.push(row);
    }
    return picked.map((r) => ({
      id: r.id,
      overallRating: Number(r.overallRating),
      comment: r.comment,
      buyerName: r.buyerName,
      artisan: { slug: r.artisanSlug, name: r.artisanName },
      createdAt: new Date(r.createdAt).toISOString(),
    }));
  }

  /** TK-05: chỉ tổng hợp lô thuộc cùng phạm vi sản phẩm công khai; ngày theo Clock. */
  async homeFieldStatus(now: Date) {
    const today = vnDate(now);
    const [counts, publicProfiles] = await Promise.all([
      visibleProductsQuery(this.products)
        .innerJoin(Batch, 'b', 'b.productId = p.id AND b.artisanId = ap.id')
        .select(
          `COALESCE(SUM(CASE WHEN b.status = 'published' AND b.startDate <= :today
        AND b.expectedHarvestOn > :soon THEN 1 ELSE 0 END), 0)`,
          'growing',
        )
        .addSelect(
          `COALESCE(SUM(CASE WHEN b.status = 'published' AND b.startDate <= :today
        AND b.expectedHarvestOn BETWEEN :today AND :soon THEN 1 ELSE 0 END), 0)`,
          'harvestSoon',
        )
        .addSelect(
          `COALESCE(SUM(CASE WHEN
        (b.status = 'published' AND b.startDate <= :today
          AND b.expectedHarvestOn >= :recent AND b.expectedHarvestOn < :today)
        OR (b.status = 'closed' AND b.closedAt BETWEEN :recentStart AND :now) THEN 1 ELSE 0 END), 0)`,
          'harvested',
        )
        .setParameters({
          today,
          soon: addDays(today, 14),
          recent: addDays(today, -30),
          recentStart: new Date(`${addDays(today, -30)}T00:00:00+07:00`),
          now,
        })
        .getRawOne<{ growing: string; harvestSoon: string; harvested: string }>(),
      this.profiles
        .createQueryBuilder('p')
        .innerJoin(Account, 'a', 'a.id = p.accountId')
        .where(activeFarmSql('p', 'a'))
        .andWhere('p.publicReady = :ready', { ready: true })
        .getMany(),
    ]);
    const openFarms = publicProfiles.filter((p) => visitStatus(p, now).state === 'open').length;
    return {
      growing: Number(counts?.growing ?? 0),
      harvestSoon: Number(counts?.harvestSoon ?? 0),
      harvested: Number(counts?.harvested ?? 0),
      openFarms,
    };
  }
}
