import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommercialAccounts1795477600000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE accounts ADD COLUMN "emailVerifiedAt" timestamptz');
    await runner.query('UPDATE accounts SET "emailVerifiedAt" = CURRENT_TIMESTAMP');
    await runner.query(`CREATE TABLE email_verification_tokens (
      "accountId" uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      "tokenHash" varchar(64) NOT NULL UNIQUE, "expiresAt" timestamptz NOT NULL
    )`);
    await runner.query(`CREATE TABLE saved_addresses (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      "accountId" uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      label varchar(80) NOT NULL, "recipientName" varchar(120) NOT NULL,
      "recipientPhone" varchar(16) NOT NULL, address varchar(255) NOT NULL,
      ward varchar(100) NOT NULL, district varchar(100) NOT NULL,
      "isDefault" boolean NOT NULL DEFAULT false
    )`);
    await runner.query('CREATE INDEX saved_addresses_account ON saved_addresses ("accountId")');
    await runner.query(
      'CREATE UNIQUE INDEX saved_addresses_one_default ON saved_addresses ("accountId") WHERE "isDefault"',
    );
    await runner.query(`CREATE TABLE business_profiles (
      "accountId" uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      "companyName" varchar(160) NOT NULL, "taxCode" varchar(13) NOT NULL CHECK ("taxCode" ~ '^[0-9]{10}([0-9]{3})?$'),
      "billingAddress" varchar(255) NOT NULL, "invoiceEmail" varchar(254) NOT NULL
    )`);
    await runner.query(`CREATE TABLE idempotency_keys (
      key uuid NOT NULL, "accountId" uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      route varchar(250) NOT NULL, "requestHash" varchar(64) NOT NULL, "statusCode" int NOT NULL,
      "responseBody" jsonb NOT NULL, "expiresAt" timestamptz NOT NULL,
      PRIMARY KEY ("accountId", route, key)
    )`);
    await runner.query('CREATE INDEX idempotency_keys_expiry ON idempotency_keys ("expiresAt")');
    await runner.query(`CREATE TABLE pending_uploads (
      id uuid PRIMARY KEY, "createdAt" timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query('CREATE INDEX pending_uploads_age ON pending_uploads ("createdAt")');
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const table of [
      'pending_uploads',
      'idempotency_keys',
      'business_profiles',
      'saved_addresses',
      'email_verification_tokens',
    ]) {
      await runner.query(`DROP TABLE ${table}`);
    }
    await runner.query('ALTER TABLE accounts DROP COLUMN "emailVerifiedAt"');
  }
}
