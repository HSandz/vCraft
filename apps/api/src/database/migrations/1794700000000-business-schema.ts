import { MigrationInterface, QueryRunner } from 'typeorm';

export class BusinessSchema1794700000000 implements MigrationInterface {
  name = 'BusinessSchema1794700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "status_history" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "entityType" character varying(32) NOT NULL, "entityId" uuid NOT NULL, "fromStatus" character varying(32), "toStatus" character varying(32) NOT NULL, "actorId" uuid, "reason" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_271a5228edb4eeb41bc01d58fac" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_813927bd540397fcabb9552033" ON "status_history"  ("entityType", "entityId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "accounts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying(254) NOT NULL, "passwordHash" character varying(255) NOT NULL, "role" character varying(16) NOT NULL, "status" character varying(16) NOT NULL, "fullName" character varying(120) NOT NULL, "phone" character varying(20) NOT NULL, "organization" character varying(160), "statusReason" text, "failedLogins" integer NOT NULL DEFAULT '0', "failedWindowStart" TIMESTAMP, "lockedUntil" TIMESTAMP, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5a7a02c20412299d198e097a8fe" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_ee66de6cdc53993296d1ceb8aa" ON "accounts"  ("email") `,
    );
    await queryRunner.query(
      `CREATE TABLE "sessions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "tokenHash" character varying(64) NOT NULL, "accountId" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "lastActiveAt" TIMESTAMP NOT NULL, CONSTRAINT "PK_3238ef96f18b355b671619111bc" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_bace6c68efc156fddac9b14bda" ON "sessions"  ("tokenHash") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6fee377066ebeed22567e4390e" ON "sessions"  ("accountId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "media_files" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "ownerType" character varying(32) NOT NULL, "ownerId" uuid NOT NULL, "visibility" character varying(8) NOT NULL DEFAULT 'public', "alt" character varying(200) NOT NULL DEFAULT '', "position" integer NOT NULL DEFAULT '0', "width" integer NOT NULL, "height" integer NOT NULL, "uploaderId" uuid, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_93b4da6741cd150e76f9ac035d8" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_04552ef548f3e6f3f77f2f4d14" ON "media_files"  ("ownerType", "ownerId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "artisan_profiles" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "accountId" uuid NOT NULL, "slug" character varying(100) NOT NULL, "version" integer NOT NULL DEFAULT '1', "ownerName" character varying(120) NOT NULL, "name" character varying(80) NOT NULL, "address" character varying(255) NOT NULL, "mainCategoryId" uuid NOT NULL, "note" text, "reviewReason" text, "reviewedBy" uuid, "reviewedAt" TIMESTAMP, "story" text, "foundedYear" integer, "generations" integer, "showPhone" boolean NOT NULL DEFAULT false, "lat" numeric(9,6), "lng" numeric(9,6), "outsideArea" boolean NOT NULL DEFAULT false, "visitEnabled" boolean NOT NULL DEFAULT false, "visitSchedule" text, "visitActivities" text, "visitFee" character varying(200), "visitNotes" text, "visitPaused" boolean NOT NULL DEFAULT false, "visitPausedReason" character varying(200), "visitReopenOn" date, "publicReady" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_d5c6ed3f0791f7c4c3c8f954638" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_502aeca5ed100fdd14c14781a1" ON "artisan_profiles"  ("accountId") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_0d9a4a85bb07687f45d782c670" ON "artisan_profiles"  ("slug") `,
    );
    await queryRunner.query(
      `CREATE TABLE "certificates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "artisanId" uuid NOT NULL, "name" character varying(160) NOT NULL, "issuer" character varying(160) NOT NULL, "issuedOn" date NOT NULL, "expiresOn" date, "verified" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_e4c7e31e2144300bea7d89eb165" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_681602b25498eb5dafde14856c" ON "certificates"  ("artisanId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "flower_categories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "slug" character varying(80) NOT NULL, "name" character varying(80) NOT NULL, "position" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_5214b2d95f819f690638fdc6d23" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_641af39567af742fb261cedffe" ON "flower_categories"  ("slug") `,
    );
    await queryRunner.query(
      `CREATE TABLE "products" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "artisanId" uuid NOT NULL, "slug" character varying(140) NOT NULL, "name" character varying(120) NOT NULL, "categoryId" uuid NOT NULL, "form" character varying(16) NOT NULL, "description" text NOT NULL, "unit" character varying(8) NOT NULL, "bundleSize" integer, "specNote" character varying(200), "referencePrice" integer NOT NULL, "priceUpdatedAt" TIMESTAMP NOT NULL, "minWholesaleQty" integer, "seasonMonths" text, "status" character varying(12) NOT NULL DEFAULT 'draft', "featured" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_0806c755e0aca124e67c0cf6d7d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b886e07c7045a2fcab56435783" ON "products"  ("artisanId") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_464f927ae360106b783ed0b410" ON "products"  ("slug") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ff56834e735fa78a15d0cf2192" ON "products"  ("categoryId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1846199852a695713b1f8f5e9a" ON "products"  ("status") `,
    );
    await queryRunner.query(
      `CREATE TABLE "batches" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(24) NOT NULL, "productId" uuid NOT NULL, "artisanId" uuid NOT NULL, "name" character varying(120) NOT NULL, "variety" character varying(160), "area" character varying(120), "startDate" date NOT NULL, "expectedQty" integer, "expectedUnit" character varying(8), "expectedHarvestOn" date, "story" text, "status" character varying(12) NOT NULL DEFAULT 'draft', "statusBeforeRevoke" character varying(12), "revokeReason" text, "publishedAt" TIMESTAMP, "closedAt" TIMESTAMP, "contentUpdatedAt" TIMESTAMP NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_55e7ff646e969b61d37eea5be7a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_4c9f441d3c72ff374f73dfbd84" ON "batches"  ("code") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e196ad8d0c5147f6e6c5694838" ON "batches"  ("productId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_01b37f16136f540d023b136d70" ON "batches"  ("artisanId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "milestones" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "batchId" uuid NOT NULL, "stage" character varying(120) NOT NULL, "doneOn" date NOT NULL, "description" text, "requestKey" character varying(64), "authorId" uuid, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_695a2e1b3d6f0e3df1633f561e8" UNIQUE ("batchId", "requestKey"), CONSTRAINT "PK_0bdbfe399c777a6a8520ff902d9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1cd8fc77a78aa37f02b6c93605" ON "milestones"  ("batchId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "quotation_requests" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(24) NOT NULL, "buyerId" uuid NOT NULL, "categoryId" uuid NOT NULL, "referenceProductId" uuid, "title" character varying(150) NOT NULL, "specification" text NOT NULL, "quantity" integer NOT NULL, "unit" character varying(8) NOT NULL, "neededOn" date NOT NULL, "bidDeadline" TIMESTAMP NOT NULL, "receiveMethod" character varying(12) NOT NULL, "deliveryAddress" character varying(255), "desiredUnitPrice" integer, "scope" character varying(10) NOT NULL, "targetArtisanId" uuid, "contactName" character varying(120) NOT NULL, "contactPhone" character varying(20) NOT NULL, "contactEmail" character varying(254) NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'draft', "version" integer NOT NULL DEFAULT '1', "sentAt" TIMESTAMP, "bidsClosedAt" TIMESTAMP, "coordinationRequestedAt" TIMESTAMP, "cancelReason" text, "cancelledBy" character varying(8), "acceptedAt" TIMESTAMP, "copiedFromId" uuid, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_22ba43f2ba7e2cefe986a56f3cd" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_3be9a638b674b19cb45539f9ea" ON "quotation_requests"  ("code") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_af8474a8f77f090a29960faf9e" ON "quotation_requests"  ("buyerId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2860f66821ef0be7d85a5cc5c1" ON "quotation_requests"  ("status") `,
    );
    await queryRunner.query(
      `CREATE TABLE "quotation_invitations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "requestId" uuid NOT NULL, "artisanId" uuid NOT NULL, "declinedAt" TIMESTAMP, "declineReason" character varying(300), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_e595645354809119b058c7fc174" UNIQUE ("requestId", "artisanId"), CONSTRAINT "PK_c58329db419b5e1c864dd2df630" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_281d141893d1ae9a7662c1bc81" ON "quotation_invitations"  ("requestId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6caccb6aae8b5407486abb34c1" ON "quotation_invitations"  ("artisanId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "bids" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "requestId" uuid NOT NULL, "artisanId" uuid NOT NULL, "unitPrice" integer NOT NULL, "quantity" integer NOT NULL, "deliverableOn" date NOT NULL, "validUntil" date NOT NULL, "note" character varying(500), "status" character varying(12) NOT NULL DEFAULT 'submitted', "version" integer NOT NULL DEFAULT '1', "submittedAt" TIMESTAMP NOT NULL, "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_74f51fcf0a957a18a85d72f7ecd" UNIQUE ("requestId", "artisanId"), CONSTRAINT "PK_7950d066d322aab3a488ac39fe5" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_9dd187456b416810b1d40ef083" ON "bids"  ("requestId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_56afd3e2d257ad40fe4f6026cc" ON "bids"  ("artisanId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "supply_plans" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "requestId" uuid NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'draft', "version" integer NOT NULL DEFAULT '1', "note" character varying(1000), "rejectReason" character varying(500), "createdById" uuid NOT NULL, "sentAt" TIMESTAMP, "decidedAt" TIMESTAMP, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_24147f86b7f6deec6cf6e8c7eb7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4199b42734fd91cd9aec6c0877" ON "supply_plans"  ("requestId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "supply_plan_lines" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "planId" uuid NOT NULL, "bidId" uuid NOT NULL, "artisanId" uuid NOT NULL, "quantity" integer NOT NULL, "unitPrice" integer NOT NULL, "deliverableOn" date NOT NULL, CONSTRAINT "PK_967120e7ce689275853b5e630db" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_3f85d1f69897b156da44ca56d4" ON "supply_plan_lines"  ("planId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "orders" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "requestId" uuid NOT NULL, "planId" uuid, "quantity" integer NOT NULL, "totalValue" integer NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_710e2d4957aa5878dfe94e4ac2f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_e78b6e823dc14c7f53806b1e6c" ON "orders"  ("requestId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "allocations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "orderId" uuid NOT NULL, "artisanId" uuid NOT NULL, "bidId" uuid NOT NULL, "quantity" integer NOT NULL, "unitPrice" integer NOT NULL, "committedOn" date NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'pending', "startedOn" date, "deliveredOn" date, "deliveredQty" integer, "shortfallReason" character varying(500), "cancelReason" character varying(500), "receivedAt" TIMESTAMP, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ca63099fc248466264af0fa6f1f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_51f7af2f9c9ccdddf83946a096" ON "allocations"  ("orderId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_dfb2fa603c8045379261bf95f3" ON "allocations"  ("artisanId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "allocation_notes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "allocationId" uuid NOT NULL, "note" character varying(1000) NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_1e1487a12dffff46e87824cca82" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_82e4c8bc1b3f67fbe898e8ad55" ON "allocation_notes"  ("allocationId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "allocation_batches" ("allocationId" uuid NOT NULL, "batchId" uuid NOT NULL, CONSTRAINT "PK_c0c2a480135b8dd97acb1e4745c" PRIMARY KEY ("allocationId", "batchId"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "news_posts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "slug" character varying(170) NOT NULL, "title" character varying(150) NOT NULL, "category" character varying(32) NOT NULL, "body" text NOT NULL, "scope" character varying(10) NOT NULL, "status" character varying(10) NOT NULL DEFAULT 'draft', "pinned" boolean NOT NULL DEFAULT false, "effectiveFrom" TIMESTAMP, "effectiveTo" TIMESTAMP, "publishedAt" TIMESTAMP, "authorId" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_95a44578e2b4bb7ca42e3ef4de6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_f95fffe8fe305779d91176ffce" ON "news_posts"  ("slug") `,
    );
    await queryRunner.query(
      `CREATE TABLE "notifications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "accountId" uuid NOT NULL, "type" character varying(40) NOT NULL, "title" character varying(160) NOT NULL, "body" character varying(400), "link" character varying(200), "readAt" TIMESTAMP, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_6a72c3c0f683f6462415e653c3a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8da0a4cd8d74c9fdcbe94afc70" ON "notifications"  ("accountId") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_8da0a4cd8d74c9fdcbe94afc70"`);
    await queryRunner.query(`DROP TABLE "notifications"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_f95fffe8fe305779d91176ffce"`);
    await queryRunner.query(`DROP TABLE "news_posts"`);
    await queryRunner.query(`DROP TABLE "allocation_batches"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_82e4c8bc1b3f67fbe898e8ad55"`);
    await queryRunner.query(`DROP TABLE "allocation_notes"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_dfb2fa603c8045379261bf95f3"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_51f7af2f9c9ccdddf83946a096"`);
    await queryRunner.query(`DROP TABLE "allocations"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_e78b6e823dc14c7f53806b1e6c"`);
    await queryRunner.query(`DROP TABLE "orders"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_3f85d1f69897b156da44ca56d4"`);
    await queryRunner.query(`DROP TABLE "supply_plan_lines"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_4199b42734fd91cd9aec6c0877"`);
    await queryRunner.query(`DROP TABLE "supply_plans"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_56afd3e2d257ad40fe4f6026cc"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_9dd187456b416810b1d40ef083"`);
    await queryRunner.query(`DROP TABLE "bids"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_6caccb6aae8b5407486abb34c1"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_281d141893d1ae9a7662c1bc81"`);
    await queryRunner.query(`DROP TABLE "quotation_invitations"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_2860f66821ef0be7d85a5cc5c1"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_af8474a8f77f090a29960faf9e"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_3be9a638b674b19cb45539f9ea"`);
    await queryRunner.query(`DROP TABLE "quotation_requests"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_1cd8fc77a78aa37f02b6c93605"`);
    await queryRunner.query(`DROP TABLE "milestones"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_01b37f16136f540d023b136d70"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_e196ad8d0c5147f6e6c5694838"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_4c9f441d3c72ff374f73dfbd84"`);
    await queryRunner.query(`DROP TABLE "batches"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_1846199852a695713b1f8f5e9a"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_ff56834e735fa78a15d0cf2192"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_464f927ae360106b783ed0b410"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_b886e07c7045a2fcab56435783"`);
    await queryRunner.query(`DROP TABLE "products"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_641af39567af742fb261cedffe"`);
    await queryRunner.query(`DROP TABLE "flower_categories"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_681602b25498eb5dafde14856c"`);
    await queryRunner.query(`DROP TABLE "certificates"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_0d9a4a85bb07687f45d782c670"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_502aeca5ed100fdd14c14781a1"`);
    await queryRunner.query(`DROP TABLE "artisan_profiles"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_04552ef548f3e6f3f77f2f4d14"`);
    await queryRunner.query(`DROP TABLE "media_files"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_6fee377066ebeed22567e4390e"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_bace6c68efc156fddac9b14bda"`);
    await queryRunner.query(`DROP TABLE "sessions"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_ee66de6cdc53993296d1ceb8aa"`);
    await queryRunner.query(`DROP TABLE "accounts"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_813927bd540397fcabb9552033"`);
    await queryRunner.query(`DROP TABLE "status_history"`);
  }
}
