import { Table, TableIndex } from 'typeorm';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Thêm bảng phản ánh của khách mua (QT-PB-17). Chỉ thêm, không sửa bảng hiện có. */
export class OrderComplaints1794872800000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: 'order_complaints',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'uuid',
          },
          { name: 'orderId', type: 'uuid' },
          { name: 'allocationId', type: 'uuid' },
          { name: 'buyerId', type: 'uuid' },
          { name: 'content', type: 'varchar', length: '1000' },
          { name: 'status', type: 'varchar', length: '8', default: "'open'" },
          { name: 'version', type: 'int', default: 1 },
          { name: 'reply', type: 'varchar', length: '1000', isNullable: true },
          { name: 'closedById', type: 'uuid', isNullable: true },
          { name: 'closedAt', type: 'timestamp', isNullable: true },
          { name: 'createdAt', type: 'timestamp', default: 'now()' },
          { name: 'updatedAt', type: 'timestamp', default: 'now()' },
        ],
      }),
    );
    for (const column of ['orderId', 'allocationId', 'buyerId']) {
      await runner.createIndex(
        'order_complaints',
        new TableIndex({ name: `IDX_order_complaints_${column}`, columnNames: [column] }),
      );
    }
    // Chốt chặn cuối: mỗi phần phân bổ có tối đa một phản ánh đang mở (chỉ mục từng phần, tính năng của PostgreSQL).
    await runner.createIndex(
      'order_complaints',
      new TableIndex({
        name: 'UQ_order_complaints_open_allocation',
        columnNames: ['allocationId'],
        isUnique: true,
        where: "status = 'open'",
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable('order_complaints', true);
  }
}
