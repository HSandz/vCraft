import { Table, TableIndex } from 'typeorm';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** QT-PB-18: bảng đề nghị điều phối lại số lượng giữa các nhà vườn. Chỉ thêm, không sửa bảng hiện có. */
export class OrderReallocations1795132000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: 'reallocation_proposals',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'uuid',
          },
          { name: 'orderId', type: 'uuid' },
          { name: 'requestId', type: 'uuid' },
          { name: 'sourceAllocationId', type: 'uuid' },
          { name: 'receiverArtisanId', type: 'uuid' },
          { name: 'receiverBidId', type: 'uuid' },
          { name: 'quantity', type: 'int' },
          { name: 'unitPrice', type: 'int' },
          { name: 'committedOn', type: 'date' },
          { name: 'reason', type: 'varchar', length: '500' },
          { name: 'status', type: 'varchar', length: '10', default: "'pending'" },
          { name: 'buyerRequired', type: 'boolean', default: false },
          { name: 'valueDelta', type: 'int', default: 0 },
          { name: 'receiverConfirmedAt', type: 'timestamp', isNullable: true },
          { name: 'buyerConfirmedAt', type: 'timestamp', isNullable: true },
          { name: 'declinedBy', type: 'varchar', length: '8', isNullable: true },
          { name: 'declineReason', type: 'varchar', length: '500', isNullable: true },
          { name: 'expiredReason', type: 'varchar', length: '300', isNullable: true },
          { name: 'appliedAllocationId', type: 'uuid', isNullable: true },
          { name: 'createdById', type: 'uuid' },
          { name: 'decidedAt', type: 'timestamp', isNullable: true },
          { name: 'version', type: 'int', default: 1 },
          { name: 'createdAt', type: 'timestamp', default: 'now()' },
          { name: 'updatedAt', type: 'timestamp', default: 'now()' },
        ],
      }),
    );
    for (const column of ['orderId', 'requestId', 'sourceAllocationId', 'receiverArtisanId']) {
      await runner.createIndex(
        'reallocation_proposals',
        new TableIndex({ name: `IDX_reallocation_proposals_${column}`, columnNames: [column] }),
      );
    }
    // Chốt chặn cuối: mỗi phần nguồn có tối đa một đề nghị đang chờ (chỉ mục từng phần, tính năng của PostgreSQL).
    await runner.createIndex(
      'reallocation_proposals',
      new TableIndex({
        name: 'UQ_reallocation_proposals_pending_source',
        columnNames: ['sourceAllocationId'],
        isUnique: true,
        where: "status = 'pending'",
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable('reallocation_proposals', true);
  }
}
