import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommercialPhase21795650400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE accounts ADD CONSTRAINT commercial_account_role CHECK (role IN
        ('buyer','artisan','artisan_staff','admin','moderator','coordinator','finance_admin','super_admin','shipper'));
      ALTER TABLE sessions ADD COLUMN "factorVerifiedAt" timestamptz,
        ADD COLUMN "factorEmailHash" text, ADD COLUMN "factorEmailExpiresAt" timestamptz;
      CREATE TABLE account_factors (
        "accountId" uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
        secret text NOT NULL, "enabledAt" timestamptz, "setupExpiresAt" timestamptz NOT NULL,
        "lastCounter" bigint NOT NULL DEFAULT -1
      );

      ALTER TABLE orders ADD COLUMN status varchar(24) CHECK (status IN
        ('awaiting_deposit','in_production','delivered','disputed','completed','cancelled')),
        ADD COLUMN "depositDueAt" timestamptz,
        ADD COLUMN "depositBps" int NOT NULL DEFAULT 3000 CHECK ("depositBps" IN (3000,10000)),
        ADD COLUMN "commissionBps" int NOT NULL DEFAULT 300 CHECK ("commissionBps" BETWEEN 0 AND 10000);
      CREATE INDEX orders_deposit_due ON orders ("depositDueAt") WHERE status = 'awaiting_deposit';
      ALTER TABLE allocations ADD COLUMN "deliveredAt" timestamptz, ADD COLUMN "inspectionEndsAt" timestamptz,
        ADD CONSTRAINT allocation_phase2_status CHECK (status IN
          ('pending','in_production','packed','in_transit','delivered','confirmed','disputed','reallocated','cancelled'));
      UPDATE allocations SET status = 'confirmed' WHERE status = 'delivered' AND "receivedAt" IS NOT NULL;
      CREATE INDEX allocations_inspection_due ON allocations ("inspectionEndsAt") WHERE status = 'delivered';

      CREATE TABLE payment_transactions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "orderId" uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
        "intentId" uuid REFERENCES payment_transactions(id) ON DELETE RESTRICT,
        provider varchar(16) NOT NULL CHECK (provider IN ('vietqr','vnpay','momo','manual_bank','cod')),
        type varchar(16) NOT NULL CHECK (type IN ('deposit','balance','full','refund','top_up')),
        status varchar(16) NOT NULL CHECK (status IN ('initiated','settled','refund_pending')),
        "amountVnd" bigint NOT NULL CHECK ("amountVnd" > 0),
        "paymentRef" varchar(80) NOT NULL, "externalEventId" varchar(120), "expiresAt" timestamptz,
        "actorId" uuid REFERENCES accounts(id) ON DELETE RESTRICT,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CHECK ((status = 'initiated' AND "intentId" IS NULL AND "expiresAt" IS NOT NULL) OR
               (status = 'settled' AND "intentId" IS NOT NULL) OR
               (status = 'refund_pending' AND type = 'refund'))
      );
      CREATE UNIQUE INDEX payment_gateway_event ON payment_transactions (provider,"externalEventId") WHERE "externalEventId" IS NOT NULL;
      CREATE UNIQUE INDEX payment_intent_ref ON payment_transactions ("paymentRef") WHERE status = 'initiated';
      CREATE UNIQUE INDEX payment_one_settlement ON payment_transactions ("intentId") WHERE "intentId" IS NOT NULL;
      CREATE INDEX payment_order ON payment_transactions ("orderId","createdAt");

      CREATE TABLE farm_wallets (
        "artisanId" uuid PRIMARY KEY REFERENCES artisan_profiles(id) ON DELETE RESTRICT,
        "pendingEscrowVnd" bigint NOT NULL DEFAULT 0 CHECK ("pendingEscrowVnd" >= 0),
        "availableBalanceVnd" bigint NOT NULL DEFAULT 0 CHECK ("availableBalanceVnd" >= 0),
        "totalWithdrawnVnd" bigint NOT NULL DEFAULT 0 CHECK ("totalWithdrawnVnd" >= 0),
        version int NOT NULL DEFAULT 1 CHECK (version > 0)
      );
      INSERT INTO farm_wallets ("artisanId") SELECT id FROM artisan_profiles;
      CREATE TABLE escrow_ledger (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "orderId" uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
        "allocationId" uuid NOT NULL REFERENCES allocations(id) ON DELETE RESTRICT,
        "paymentId" uuid REFERENCES payment_transactions(id) ON DELETE RESTRICT,
        "entryType" varchar(16) NOT NULL CHECK ("entryType" IN ('hold','freeze','unfreeze','release_farm','commission','refund_buyer','adjustment')),
        "amountVnd" bigint NOT NULL CHECK ("amountVnd" >= 0),
        "balanceAfterVnd" bigint NOT NULL CHECK ("balanceAfterVnd" >= 0),
        "actorId" uuid REFERENCES accounts(id) ON DELETE RESTRICT,
        "idempotencyKey" varchar(160) NOT NULL UNIQUE,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        sequence bigint GENERATED ALWAYS AS IDENTITY
      );
      CREATE INDEX escrow_allocation ON escrow_ledger ("allocationId", sequence DESC);

      CREATE TABLE payouts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "artisanId" uuid NOT NULL REFERENCES farm_wallets("artisanId") ON DELETE RESTRICT,
        "requestedById" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "amountVnd" bigint NOT NULL CHECK ("amountVnd" >= 100000),
        "bankSnapshot" jsonb NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE payout_events (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "payoutId" uuid NOT NULL REFERENCES payouts(id) ON DELETE RESTRICT,
        status varchar(16) NOT NULL CHECK (status IN ('requested','approved','paid','rejected')),
        "actorId" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "approvedById" uuid REFERENCES accounts(id) ON DELETE RESTRICT,
        "bankRefCode" varchar(120) UNIQUE, "paidAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        UNIQUE ("payoutId",status),
        CHECK (status <> 'paid' OR ("bankRefCode" IS NOT NULL AND "paidAt" IS NOT NULL))
      );
      CREATE TABLE invoices (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "invoiceNumber" bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
        "orderId" uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
        "paymentId" uuid UNIQUE REFERENCES payment_transactions(id) ON DELETE RESTRICT,
        type varchar(20) NOT NULL CHECK (type IN ('pro_forma','payment_receipt','vat_request')),
        "amountVnd" bigint NOT NULL CHECK ("amountVnd" >= 0),
        snapshot jsonb NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX invoice_order_kind ON invoices ("orderId",type) WHERE "paymentId" IS NULL;

      CREATE TABLE shipment_manifests (
        code uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "orderId" uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
        "shipperId" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "createdById" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE shipments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "allocationId" uuid NOT NULL REFERENCES allocations(id) ON DELETE RESTRICT,
        mode varchar(24) NOT NULL CHECK (mode IN ('pickup','farm_delivery','cooperative_cold_truck','3pl')),
        "timeSlot" varchar(11) NOT NULL CHECK ("timeSlot" IN ('04:00-07:00','08:00-11:00','14:00-17:00','18:00-21:00')),
        "shipperId" uuid REFERENCES accounts(id) ON DELETE RESTRICT,
        "manifestCode" uuid REFERENCES shipment_manifests(code) ON DELETE RESTRICT,
        "plannedQty" int NOT NULL CHECK ("plannedQty" > 0),
        "deliveredQty" int NOT NULL DEFAULT 0 CHECK ("deliveredQty" BETWEEN 0 AND "plannedQty"),
        "recipientName" varchar(120), "deliveryOtpHash" text, "deliveryOtpSecret" text,
        "otpVerifiedAt" timestamptz, "podNotes" text, "deliveredAt" timestamptz,
        status varchar(16) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','in_transit','delivered','cancelled')),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CHECK (status <> 'delivered' OR ("otpVerifiedAt" IS NOT NULL AND "deliveredAt" IS NOT NULL AND "recipientName" IS NOT NULL))
      );
      CREATE INDEX shipment_allocation ON shipments ("allocationId");
      CREATE INDEX shipment_shipper ON shipments ("shipperId");

      CREATE TABLE disputes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "allocationId" uuid NOT NULL REFERENCES allocations(id) ON DELETE RESTRICT,
        "buyerId" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        reason varchar(32) NOT NULL CHECK (reason IN ('damaged_in_transit','wilted_or_poor_quality','wrong_variety_or_spec','short_quantity','never_arrived')),
        "requestedRemedy" varchar(24) NOT NULL CHECK ("requestedRemedy" IN ('partial_refund','full_refund','replacement_delivery')),
        "requestedRefundVnd" bigint CHECK ("requestedRefundVnd" > 0),
        description text NOT NULL, "vendorResponse" text,
        status varchar(24) NOT NULL CHECK (status IN ('draft','awaiting_vendor_response','under_mediation','resolved','closed')),
        "vendorResponseDueAt" timestamptz,
        verdict varchar(16) CHECK (verdict IN ('full_refund','partial_refund','replacement','rejected')),
        "verdictNote" text, "refundVnd" bigint CHECK ("refundVnd" >= 0),
        "verdictById" uuid REFERENCES accounts(id) ON DELETE RESTRICT,
        version int NOT NULL DEFAULT 1,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX dispute_one_live ON disputes ("allocationId") WHERE status <> 'closed';
      CREATE INDEX dispute_vendor_due ON disputes ("vendorResponseDueAt") WHERE status = 'awaiting_vendor_response';

      ALTER TABLE shipments ADD COLUMN "replacementDisputeId" uuid UNIQUE REFERENCES disputes(id) ON DELETE RESTRICT,
        ADD CONSTRAINT shipment_delivered_quantity CHECK (status <> 'delivered' OR
          ("replacementDisputeId" IS NULL AND "deliveredQty" > 0) OR
          ("replacementDisputeId" IS NOT NULL AND "deliveredQty" = 0));
      ALTER TABLE status_history ADD COLUMN "actorRole" varchar(16), ADD COLUMN "metadataJson" jsonb;
      CREATE FUNCTION reject_financial_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Financial record is append-only' USING ERRCODE = '55000'; END;
      $$;
      CREATE TRIGGER payment_append_only BEFORE UPDATE OR DELETE ON payment_transactions FOR EACH ROW EXECUTE FUNCTION reject_financial_mutation();
      CREATE TRIGGER escrow_append_only BEFORE UPDATE OR DELETE ON escrow_ledger FOR EACH ROW EXECUTE FUNCTION reject_financial_mutation();
      CREATE TRIGGER payout_append_only BEFORE UPDATE OR DELETE ON payouts FOR EACH ROW EXECUTE FUNCTION reject_financial_mutation();
      CREATE TRIGGER payout_event_append_only BEFORE UPDATE OR DELETE ON payout_events FOR EACH ROW EXECUTE FUNCTION reject_financial_mutation();
      CREATE TRIGGER invoice_append_only BEFORE UPDATE OR DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION reject_financial_mutation();
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DROP TABLE disputes, shipments, shipment_manifests, invoices, payout_events, payouts, escrow_ledger, farm_wallets, payment_transactions, account_factors;
      DROP FUNCTION reject_financial_mutation();
      ALTER TABLE status_history DROP COLUMN "actorRole", DROP COLUMN "metadataJson";
      ALTER TABLE allocations DROP CONSTRAINT allocation_phase2_status, DROP COLUMN "deliveredAt", DROP COLUMN "inspectionEndsAt";
      UPDATE allocations SET status = 'delivered' WHERE status = 'confirmed';
      UPDATE allocations SET status = 'in_production' WHERE status IN ('packed','in_transit','disputed');
      UPDATE allocations SET status = 'cancelled' WHERE status = 'reallocated';
      ALTER TABLE orders DROP COLUMN status, DROP COLUMN "depositDueAt", DROP COLUMN "depositBps", DROP COLUMN "commissionBps";
      ALTER TABLE sessions DROP COLUMN "factorVerifiedAt", DROP COLUMN "factorEmailHash", DROP COLUMN "factorEmailExpiresAt";
      ALTER TABLE accounts DROP CONSTRAINT commercial_account_role;
    `);
  }
}
