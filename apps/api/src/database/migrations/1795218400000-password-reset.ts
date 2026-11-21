import { Table, TableIndex } from 'typeorm';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** QT-TK-08: mã đặt lại mật khẩu (chỉ lưu băm) và bộ đếm giới hạn tần suất. Chỉ thêm, không sửa bảng hiện có. */
export class PasswordReset1795218400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: 'password_reset_tokens',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'uuid',
          },
          { name: 'accountId', type: 'uuid' },
          { name: 'tokenHash', type: 'varchar', length: '64' },
          { name: 'expiresAt', type: 'timestamp' },
          { name: 'usedAt', type: 'timestamp', isNullable: true },
          { name: 'createdAt', type: 'timestamp', default: 'now()' },
        ],
      }),
    );
    await runner.createIndex(
      'password_reset_tokens',
      new TableIndex({ name: 'IDX_password_reset_tokens_account', columnNames: ['accountId'] }),
    );
    await runner.createIndex(
      'password_reset_tokens',
      new TableIndex({
        name: 'UQ_password_reset_tokens_hash',
        columnNames: ['tokenHash'],
        isUnique: true,
      }),
    );
    await runner.createTable(
      new Table({
        name: 'rate_limit_buckets',
        columns: [
          { name: 'key', type: 'varchar', length: '64', isPrimary: true },
          { name: 'windowStart', type: 'timestamp' },
          { name: 'count', type: 'int', default: 0 },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable('rate_limit_buckets', true);
    await runner.dropTable('password_reset_tokens', true);
  }
}
