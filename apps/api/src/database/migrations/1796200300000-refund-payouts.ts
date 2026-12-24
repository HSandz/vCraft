import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Tài khoản nhận hoàn của khách và bút toán đã chi hoàn tiền. */
export class RefundPayouts1796200300000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
      CREATE TABLE refund_accounts (
        "accountId" uuid NOT NULL,
        "bankCode" varchar(32) NOT NULL,
        "accountNumber" varchar(40) NOT NULL,
        "accountHolder" varchar(120) NOT NULL,
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT refund_accounts_pkey PRIMARY KEY ("accountId"),
        CONSTRAINT "refund_accounts_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE TABLE refund_payouts (
        id uuid NOT NULL DEFAULT uuid_generate_v4(),
        "paymentId" uuid NOT NULL,
        method varchar(16) NOT NULL,
        "bankReference" varchar(120) NOT NULL,
        note varchar(500),
        "bankCode" varchar(32),
        "accountNumber" varchar(40),
        "accountHolder" varchar(120),
        "paidById" uuid NOT NULL,
        "paidAt" timestamptz NOT NULL,
        CONSTRAINT refund_payouts_pkey PRIMARY KEY (id),
        CONSTRAINT "refund_payouts_paymentId_key" UNIQUE ("paymentId"),
        CONSTRAINT refund_payouts_method_check CHECK (method IN ('bank_transfer', 'gateway')),
        CONSTRAINT refund_payouts_account_check CHECK (
          (method = 'gateway' AND num_nonnulls("bankCode", "accountNumber", "accountHolder") = 0) OR
          (method = 'bank_transfer' AND num_nonnulls("bankCode", "accountNumber", "accountHolder") = 3)),
        CONSTRAINT "refund_payouts_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES payment_transactions(id) ON DELETE RESTRICT,
        CONSTRAINT "refund_payouts_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES accounts(id) ON DELETE RESTRICT
      );
      CREATE TRIGGER refund_payout_append_only BEFORE UPDATE OR DELETE ON refund_payouts FOR EACH ROW EXECUTE FUNCTION reject_financial_mutation();
    `);
  }

  async down(db: QueryRunner) {
    await db.query('DROP TABLE refund_payouts, refund_accounts');
  }
}
