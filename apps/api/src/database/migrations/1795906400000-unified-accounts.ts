import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tài khoản thành viên chung (plans/003): buyer/artisan/artisan_staff gộp thành `member`; trạng thái
 * duyệt hồ sơ chuyển từ tài khoản sang `artisan_profiles.status`.
 */
export class UnifiedAccounts1795906400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE artisan_profiles
        ADD COLUMN status varchar(16),
        ADD COLUMN "statusReason" text;

      -- Trạng thái nhà vườn lấy từ tài khoản chủ; chủ bị tạm khóa thì nhà vườn tạm ngưng, giữ lý do.
      UPDATE artisan_profiles p
         SET status = a.status, "statusReason" = a."statusReason"
        FROM accounts a
       WHERE a.id = p."accountId" AND a.status IN ('pending', 'rejected', 'active');
      UPDATE artisan_profiles p
         SET status = 'suspended', "statusReason" = a."statusReason"
        FROM accounts a
       WHERE a.id = p."accountId" AND a.status = 'suspended';
      UPDATE artisan_profiles SET status = 'active' WHERE status IS NULL;

      ALTER TABLE artisan_profiles
        ALTER COLUMN status SET NOT NULL,
        ADD CONSTRAINT artisan_profile_status CHECK (status IN ('pending','rejected','active','suspended'));
      CREATE INDEX artisan_profiles_status ON artisan_profiles (status);

      ALTER TABLE accounts DROP CONSTRAINT commercial_account_role;
      UPDATE accounts SET role = 'member' WHERE role IN ('buyer','artisan','artisan_staff');
      UPDATE accounts SET status = 'active' WHERE status IN ('pending','rejected');
      ALTER TABLE accounts ADD CONSTRAINT commercial_account_role CHECK (role IN
        ('member','admin','moderator','coordinator','finance_admin','super_admin','shipper'));
      ALTER TABLE accounts ADD CONSTRAINT account_status CHECK (status IN ('active','suspended'));
      ALTER TABLE accounts ALTER COLUMN phone DROP NOT NULL;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE accounts DROP CONSTRAINT account_status;
      ALTER TABLE accounts DROP CONSTRAINT commercial_account_role;
      -- Khôi phục vai trò gần đúng: chủ vườn → artisan, nhân viên → artisan_staff, còn lại → buyer.
      UPDATE accounts SET role = 'buyer' WHERE role = 'member';
      UPDATE accounts a SET role = 'artisan_staff'
        WHERE role = 'buyer' AND EXISTS (SELECT 1 FROM farm_staff fs WHERE fs."accountId" = a.id);
      UPDATE accounts a SET role = 'artisan'
        WHERE EXISTS (SELECT 1 FROM artisan_profiles p WHERE p."accountId" = a.id);
      UPDATE accounts a SET status = p.status, "statusReason" = COALESCE(p."statusReason", a."statusReason")
        FROM artisan_profiles p
       WHERE p."accountId" = a.id AND p.status IN ('pending','rejected');
      UPDATE accounts SET phone = '' WHERE phone IS NULL;
      ALTER TABLE accounts ALTER COLUMN phone SET NOT NULL;
      ALTER TABLE accounts ADD CONSTRAINT commercial_account_role CHECK (role IN
        ('buyer','artisan','artisan_staff','admin','moderator','coordinator','finance_admin','super_admin','shipper'));

      DROP INDEX artisan_profiles_status;
      ALTER TABLE artisan_profiles DROP CONSTRAINT artisan_profile_status,
        DROP COLUMN "statusReason", DROP COLUMN status;
    `);
  }
}
