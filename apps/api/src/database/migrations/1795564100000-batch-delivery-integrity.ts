import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BatchDeliveryIntegrity1795564100000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      -- Ghi lại số liệu cũ theo từng lô để có thể đối chiếu giao dịch ngoài phạm vi đã giữ.
      INSERT INTO status_history ("entityType","entityId","fromStatus","toStatus",reason)
      SELECT 'batch_capacity', id, NULL, 'reconciled',
        format('Đối chiếu giữ chỗ lịch sử: giữ %s, giao %s, năng lực %s. Số giao theo đơn được giữ nguyên.',
          "reservedQty", "deliveredQty", COALESCE("harvestedQty", "expectedQty", 0))
      FROM batches WHERE "deliveredQty" > "reservedQty"
         OR "reservedQty" > COALESCE("harvestedQty", "expectedQty", 0);

      -- Lô cũ thiếu sản lượng chỉ tiếp tục làm liên kết truy xuất.
      UPDATE allocation_batches l SET "allocatedQty" = 0 FROM batches b
        WHERE l."batchId" = b.id AND COALESCE(b."harvestedQty", b."expectedQty") IS NULL AND l."allocatedQty" > 0;

      WITH inconsistent AS (
        SELECT b.id, COALESCE(b."harvestedQty", b."expectedQty", 0) AS capacity,
              COALESCE(sum(l."allocatedQty") FILTER (WHERE a.status IN ('pending','in_production')), 0) AS pending,
              b."deliveredQty"
        FROM batches b LEFT JOIN allocation_batches l ON l."batchId" = b.id
        LEFT JOIN allocations a ON a.id = l."allocationId"
        WHERE b."deliveredQty" > b."reservedQty"
           OR b."reservedQty" > COALESCE(b."harvestedQty", b."expectedQty", 0)
        GROUP BY b.id
      )
      UPDATE batches b
        SET "deliveredQty" = LEAST(i."deliveredQty", GREATEST(0, i.capacity - i.pending)),
            "reservedQty" = LEAST(i."deliveredQty", GREATEST(0, i.capacity - i.pending)) + i.pending
        FROM inconsistent i WHERE i.id = b.id;

      ALTER TABLE batches ADD CONSTRAINT chk_batches_delivered_reservation
        CHECK ("deliveredQty" <= "reservedQty" AND
          "reservedQty" <= COALESCE("harvestedQty", "expectedQty", 0));
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE batches DROP CONSTRAINT chk_batches_delivered_reservation');
  }
}
