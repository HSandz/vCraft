import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Đơn bán lẻ: hủy có hoàn tiền, giao không thành công và phí sàn COD ghi nợ vào ví. */
export class RetailCancellation1796200000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    // Phí sàn của đơn thu hộ trừ vào ví, nên số dư khả dụng được âm (nhà vườn nợ, cấn trừ lần sau).
    await db.query(
      `ALTER TABLE "farm_wallets" DROP CONSTRAINT "farm_wallets_availableBalanceVnd_check"`,
    );
  }

  async down(db: QueryRunner) {
    // NOT VALID: ví đang âm vẫn giữ nguyên, ràng buộc chỉ áp cho lần ghi sau.
    await db.query(
      `ALTER TABLE "farm_wallets" ADD CONSTRAINT "farm_wallets_availableBalanceVnd_check" CHECK ("availableBalanceVnd" >= 0) NOT VALID`,
    );
  }
}
