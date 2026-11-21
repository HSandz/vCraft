import { Table, TableIndex } from 'typeorm';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** QT-BD-10: bảng điểm chung của làng do BQL quản lý. Chỉ thêm, không sửa bảng hiện có. */
export class VillageLandmarks1795045600000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: 'village_landmarks',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'uuid',
          },
          { name: 'name', type: 'varchar', length: '120' },
          { name: 'kind', type: 'varchar', length: '10' },
          { name: 'description', type: 'varchar', length: '500' },
          { name: 'lat', type: 'decimal', precision: 9, scale: 6 },
          { name: 'lng', type: 'decimal', precision: 9, scale: 6 },
          { name: 'outsideArea', type: 'boolean', default: false },
          { name: 'hours', type: 'varchar', length: '200', isNullable: true },
          { name: 'status', type: 'varchar', length: '8', default: "'visible'" },
          { name: 'isDemo', type: 'boolean', default: false },
          { name: 'version', type: 'int', default: 1 },
          { name: 'createdAt', type: 'timestamp', default: 'now()' },
          { name: 'updatedAt', type: 'timestamp', default: 'now()' },
        ],
      }),
    );
    await runner.createIndex(
      'village_landmarks',
      new TableIndex({ name: 'IDX_village_landmarks_status', columnNames: ['status'] }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable('village_landmarks', true);
  }
}
