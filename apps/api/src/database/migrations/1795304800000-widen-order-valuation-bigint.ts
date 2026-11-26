import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Mở rộng cột `orders.totalValue` và `reallocation_proposals.valueDelta` từ integer 32 bit sang
 * bigint để hỗ trợ giá trị đơn hàng hợp lệ vượt 2.147.483.647 đồng (ví dụ 30.000 bó × 80.000 đ = 2,4 tỷ).
 * Hoàn tác từ chối trước khi thay đổi schema nếu còn dữ liệu vượt phạm vi integer 32 bit.
 */
export class WidenOrderValuationBigint1795304800000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "orders" ALTER COLUMN "totalValue" TYPE bigint`);
    await runner.query(
      `ALTER TABLE "reallocation_proposals" ALTER COLUMN "valueDelta" TYPE bigint`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    const [ordersRow] = (await runner.query(
      `SELECT COUNT(*)::int AS count FROM "orders" WHERE "totalValue" < -2147483648 OR "totalValue" > 2147483647`,
    )) as [{ count: number }];
    const [proposalsRow] = (await runner.query(
      `SELECT COUNT(*)::int AS count FROM "reallocation_proposals" WHERE "valueDelta" < -2147483648 OR "valueDelta" > 2147483647`,
    )) as [{ count: number }];
    const orderOverflow = ordersRow?.count ?? 0;
    const deltaOverflow = proposalsRow?.count ?? 0;
    if (orderOverflow > 0 || deltaOverflow > 0) {
      throw new Error(
        `Không thể hoàn tác thu hẹp cột định giá về integer 32 bit vì còn dữ liệu vượt ngưỡng (orders.totalValue: ${orderOverflow} dòng, reallocation_proposals.valueDelta: ${deltaOverflow} dòng).`,
      );
    }
    await runner.query(
      `ALTER TABLE "reallocation_proposals" ALTER COLUMN "valueDelta" TYPE integer`,
    );
    await runner.query(`ALTER TABLE "orders" ALTER COLUMN "totalValue" TYPE integer`);
  }
}
