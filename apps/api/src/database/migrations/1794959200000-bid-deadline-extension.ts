import { TableColumn } from 'typeorm';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** QT-BG-20: lưu hạn nhận chào giá ban đầu khi yêu cầu được gia hạn. Cột nullable, hàng cũ không đổi. */
export class BidDeadlineExtension1794959200000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.addColumn(
      'quotation_requests',
      new TableColumn({ name: 'originalBidDeadline', type: 'timestamp', isNullable: true }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropColumn('quotation_requests', 'originalBidDeadline');
  }
}
