import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommercialWalletProvision1795650600000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      INSERT INTO farm_wallets ("artisanId") SELECT id FROM artisan_profiles ON CONFLICT DO NOTHING;
      CREATE FUNCTION provision_farm_wallet() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO farm_wallets ("artisanId") VALUES (NEW.id);
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER farm_wallet_provision AFTER INSERT ON artisan_profiles FOR EACH ROW EXECUTE FUNCTION provision_farm_wallet();
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'DROP TRIGGER farm_wallet_provision ON artisan_profiles; DROP FUNCTION provision_farm_wallet()',
    );
  }
}
