import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Phase4CommunityNotificationsPrivacy1795820100000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE wholesale_price_entries (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "categoryId" uuid NOT NULL REFERENCES flower_categories(id) ON DELETE RESTRICT,
        "flowerLabel" varchar(120) NOT NULL,
        grade varchar(40) NOT NULL,
        unit varchar(8) NOT NULL CHECK (unit IN ('canh','bo','chau','lang','cay','hop')),
        "minPriceVnd" bigint NOT NULL CHECK ("minPriceVnd" > 0),
        "maxPriceVnd" bigint NOT NULL CHECK ("maxPriceVnd" >= "minPriceVnd"),
        trend varchar(8) NOT NULL DEFAULT 'flat' CHECK (trend IN ('up','down','flat')),
        "effectiveWeek" varchar(16) NOT NULL,
        note varchar(400),
        "updatedById" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX wholesale_price_week_cat ON wholesale_price_entries ("effectiveWeek", "categoryId");

      CREATE TABLE notification_preferences (
        "accountId" uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
        "emailOrders" boolean NOT NULL DEFAULT true,
        "emailDisputes" boolean NOT NULL DEFAULT true,
        "emailPayouts" boolean NOT NULL DEFAULT true,
        "emailMarketing" boolean NOT NULL DEFAULT false,
        "zaloOrders" boolean NOT NULL DEFAULT false,
        "zaloUrgent" boolean NOT NULL DEFAULT true,
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE notification_outbox (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "accountId" uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        channel varchar(16) NOT NULL CHECK (channel IN ('email','zalo_sms')),
        "eventType" varchar(64) NOT NULL,
        recipient varchar(254) NOT NULL,
        subject varchar(200),
        "payloadJson" jsonb NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
        attempts int NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
        "nextAttemptAt" timestamptz NOT NULL DEFAULT now(),
        "lastError" text,
        "sentAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX notification_outbox_due ON notification_outbox ("nextAttemptAt", id) WHERE status = 'pending';

      ALTER TABLE accounts
        ADD COLUMN "privacyConsentAt" timestamptz,
        ADD COLUMN "anonymizedAt" timestamptz;
      UPDATE accounts SET "privacyConsentAt" = "createdAt" WHERE "privacyConsentAt" IS NULL;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE accounts
        DROP COLUMN IF EXISTS "anonymizedAt",
        DROP COLUMN IF EXISTS "privacyConsentAt";
      DROP TABLE IF EXISTS notification_outbox, notification_preferences, wholesale_price_entries;
    `);
  }
}
