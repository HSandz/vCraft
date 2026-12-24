import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Tham quan: hủy khung giờ có hoàn tiền và khách báo vườn không đón. */
export class TourProtection1796200200000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
      ALTER TABLE tour_bookings
        ADD "noShowNoticeAt" timestamptz,
        ADD "reportedAt" timestamptz,
        ADD "reportReason" varchar(400),
        ADD "reportResolution" varchar(16),
        ADD "reportResolvedAt" timestamptz,
        ADD "reportResolvedById" uuid,
        ADD "reportNote" varchar(400),
        ADD CONSTRAINT "tour_bookings_reportResolution_check"
          CHECK ("reportResolution" IS NULL OR "reportResolution" IN ('refund', 'release')),
        ADD CONSTRAINT "tour_bookings_reportResolvedById_fkey"
          FOREIGN KEY ("reportResolvedById") REFERENCES accounts(id) ON DELETE RESTRICT
    `);
    await db.query(
      `CREATE INDEX tour_bookings_reported ON tour_bookings ("reportedAt") WHERE "reportedAt" IS NOT NULL`,
    );
  }

  async down(db: QueryRunner) {
    await db.query('DROP INDEX tour_bookings_reported');
    await db.query(`
      ALTER TABLE tour_bookings
        DROP CONSTRAINT "tour_bookings_reportResolvedById_fkey",
        DROP CONSTRAINT "tour_bookings_reportResolution_check",
        DROP COLUMN "reportNote",
        DROP COLUMN "reportResolvedById",
        DROP COLUMN "reportResolvedAt",
        DROP COLUMN "reportResolution",
        DROP COLUMN "reportReason",
        DROP COLUMN "reportedAt",
        DROP COLUMN "noShowNoticeAt"
    `);
  }
}
