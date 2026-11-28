import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Phase4CheckoutAndTourism1795820000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE payment_checkout_sessions (
        "paymentTransactionId" uuid PRIMARY KEY REFERENCES payment_transactions(id) ON DELETE RESTRICT,
        status varchar(16) NOT NULL CHECK (status IN ('ready','failed')),
        "checkoutJson" jsonb,
        "errorCode" varchar(64),
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE tour_experiences (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "artisanId" uuid NOT NULL REFERENCES artisan_profiles(id) ON DELETE RESTRICT,
        slug varchar(140) NOT NULL UNIQUE,
        title varchar(160) NOT NULL,
        type varchar(24) NOT NULL CHECK (type IN ('photo_pass','self_cut','workshop','group_tour')),
        description text NOT NULL,
        "durationMinutes" int NOT NULL CHECK ("durationMinutes" BETWEEN 15 AND 720),
        "pricePerGuestVnd" bigint NOT NULL CHECK ("pricePerGuestVnd" > 0),
        "groupDiscountMinGuests" int CHECK ("groupDiscountMinGuests" IS NULL OR "groupDiscountMinGuests" >= 2),
        "groupDiscountBps" int NOT NULL DEFAULT 0 CHECK ("groupDiscountBps" BETWEEN 0 AND 5000),
        "freeCancelHours" int NOT NULL DEFAULT 24 CHECK ("freeCancelHours" BETWEEN 0 AND 168),
        status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused')),
        version int NOT NULL DEFAULT 1 CHECK (version > 0),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX tour_experiences_farm ON tour_experiences ("artisanId", status);

      CREATE TABLE tour_slots (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "experienceId" uuid NOT NULL REFERENCES tour_experiences(id) ON DELETE RESTRICT,
        "visitDate" date NOT NULL,
        "startTime" varchar(5) NOT NULL,
        "endTime" varchar(5) NOT NULL CHECK ("endTime" > "startTime"),
        "maxGuests" int NOT NULL CHECK ("maxGuests" > 0),
        "bookedGuests" int NOT NULL DEFAULT 0 CHECK ("bookedGuests" >= 0 AND "bookedGuests" <= "maxGuests"),
        "priceOverrideVnd" bigint CHECK ("priceOverrideVnd" IS NULL OR "priceOverrideVnd" > 0),
        status varchar(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
        version int NOT NULL DEFAULT 1 CHECK (version > 0)
      );
      CREATE INDEX tour_slots_schedule ON tour_slots ("experienceId", "visitDate", "startTime");

      CREATE TABLE tour_bookings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code varchar(20) NOT NULL UNIQUE,
        "experienceId" uuid NOT NULL REFERENCES tour_experiences(id) ON DELETE RESTRICT,
        "slotId" uuid NOT NULL REFERENCES tour_slots(id) ON DELETE RESTRICT,
        "artisanId" uuid NOT NULL REFERENCES artisan_profiles(id) ON DELETE RESTRICT,
        "buyerId" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        guests int NOT NULL CHECK (guests > 0),
        "unitPriceVnd" bigint NOT NULL CHECK ("unitPriceVnd" > 0),
        "discountVnd" bigint NOT NULL DEFAULT 0 CHECK ("discountVnd" >= 0),
        "totalVnd" bigint NOT NULL CHECK ("totalVnd" > 0 AND "totalVnd" = "unitPriceVnd" * guests - "discountVnd"),
        "commissionBps" int NOT NULL DEFAULT 500 CHECK ("commissionBps" BETWEEN 0 AND 10000),
        status varchar(24) NOT NULL CHECK (status IN ('pending_payment','confirmed','checked_in','completed','cancelled','no_show')),
        "paymentExpiresAt" timestamptz NOT NULL,
        "checkedInAt" timestamptz,
        "checkedInById" uuid REFERENCES accounts(id) ON DELETE RESTRICT,
        "completedAt" timestamptz,
        "cancelReason" varchar(400),
        version int NOT NULL DEFAULT 1 CHECK (version > 0),
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX tour_bookings_buyer ON tour_bookings ("buyerId", "createdAt" DESC);
      CREATE INDEX tour_bookings_farm ON tour_bookings ("artisanId", "createdAt" DESC);
      CREATE INDEX tour_bookings_unpaid ON tour_bookings ("paymentExpiresAt") WHERE status = 'pending_payment';
      CREATE INDEX tour_bookings_slot_active ON tour_bookings ("slotId") WHERE status IN ('confirmed','checked_in');

      ALTER TABLE payment_transactions
        DROP CONSTRAINT payment_order_context,
        ADD COLUMN "tourBookingId" uuid REFERENCES tour_bookings(id) ON DELETE RESTRICT,
        ADD CONSTRAINT payment_order_context CHECK (num_nonnulls("orderId","retailCheckoutGroupId","tourBookingId") = 1);
      CREATE UNIQUE INDEX tour_one_payment_intent ON payment_transactions ("tourBookingId")
        WHERE "tourBookingId" IS NOT NULL AND status = 'initiated';
      CREATE INDEX tour_payment_booking ON payment_transactions ("tourBookingId");

      ALTER TABLE escrow_ledger
        DROP CONSTRAINT escrow_order_context,
        ADD COLUMN "tourBookingId" uuid REFERENCES tour_bookings(id) ON DELETE RESTRICT,
        ADD CONSTRAINT escrow_order_context CHECK (
          ("orderId" IS NOT NULL AND "allocationId" IS NOT NULL AND "retailOrderId" IS NULL AND "tourBookingId" IS NULL)
          OR ("orderId" IS NULL AND "allocationId" IS NULL AND "retailOrderId" IS NOT NULL AND "tourBookingId" IS NULL)
          OR ("orderId" IS NULL AND "allocationId" IS NULL AND "retailOrderId" IS NULL AND "tourBookingId" IS NOT NULL)
        );
      CREATE INDEX tour_escrow_booking ON escrow_ledger ("tourBookingId", sequence DESC);

      ALTER TABLE reviews
        DROP CONSTRAINT review_order_context,
        ADD COLUMN "tourBookingId" uuid REFERENCES tour_bookings(id) ON DELETE RESTRICT,
        ADD CONSTRAINT review_order_context CHECK (num_nonnulls("allocationId","retailOrderId","tourBookingId") <= 1);
      CREATE UNIQUE INDEX review_tour_booking_unique ON reviews ("tourBookingId") WHERE "tourBookingId" IS NOT NULL;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DROP INDEX IF EXISTS review_tour_booking_unique;
      ALTER TABLE reviews
        DROP CONSTRAINT IF EXISTS review_order_context,
        DROP COLUMN IF EXISTS "tourBookingId",
        ADD CONSTRAINT review_order_context CHECK ("retailOrderId" IS NULL OR ("allocationId" IS NULL AND "orderId" IS NULL));

      DROP INDEX IF EXISTS tour_escrow_booking;
      ALTER TABLE escrow_ledger
        DROP CONSTRAINT IF EXISTS escrow_order_context,
        DROP COLUMN IF EXISTS "tourBookingId",
        ADD CONSTRAINT escrow_order_context CHECK (
          ("orderId" IS NOT NULL AND "allocationId" IS NOT NULL AND "retailOrderId" IS NULL)
          OR ("orderId" IS NULL AND "allocationId" IS NULL AND "retailOrderId" IS NOT NULL)
        );

      DROP INDEX IF EXISTS tour_payment_booking;
      DROP INDEX IF EXISTS tour_one_payment_intent;
      ALTER TABLE payment_transactions
        DROP CONSTRAINT IF EXISTS payment_order_context,
        DROP COLUMN IF EXISTS "tourBookingId",
        ADD CONSTRAINT payment_order_context CHECK (num_nonnulls("orderId","retailCheckoutGroupId") = 1);

      DROP TABLE IF EXISTS tour_bookings, tour_slots, tour_experiences, payment_checkout_sessions;
    `);
  }
}
