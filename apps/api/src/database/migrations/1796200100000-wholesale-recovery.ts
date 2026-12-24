import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Đơn sỉ: lối thoát khi giao hỏng, giao thiếu và hạn giao bù của khiếu nại. */
export class WholesaleRecovery1796200100000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query('ALTER TABLE "disputes" ADD "replacementDueAt" TIMESTAMP WITH TIME ZONE');
  }

  async down(db: QueryRunner) {
    await db.query('ALTER TABLE "disputes" DROP COLUMN "replacementDueAt"');
  }
}
