import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Generated,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export type PaymentTransactionProvider =
  'vietqr' | 'vnpay' | 'momo' | 'sepay' | 'manual_bank' | 'cod';
export type PaymentTransactionStatus = 'initiated' | 'settled' | 'refund_pending';
export type PaymentTransactionType = 'deposit' | 'balance' | 'full' | 'refund' | 'top_up';

/** Giao dịch thanh toán (ý định, kết quả cổng, đối soát) cho đơn sỉ, đơn lẻ và đặt tour; append-only theo thiết kế. */
@Entity('payment_transactions')
@Index('payment_gateway_event', ['provider', 'externalEventId'], {
  unique: true,
  where: '("externalEventId" IS NOT NULL)',
})
@Index('payment_intent_ref', ['paymentRef'], { unique: true, where: "(status = 'initiated')" })
@Index('payment_one_settlement', ['intentId'], { unique: true, where: '("intentId" IS NOT NULL)' })
@Index('payment_order', ['orderId', 'createdAt'])
@Index('retail_one_payment_intent', ['retailCheckoutGroupId'], {
  unique: true,
  where: '(("retailCheckoutGroupId" IS NOT NULL) AND (status = \'initiated\'))',
})
@Index('retail_payment_group', ['retailCheckoutGroupId'])
@Index('tour_one_payment_intent', ['tourBookingId'], {
  unique: true,
  where: '(("tourBookingId" IS NOT NULL) AND (status = \'initiated\'))',
})
@Index('tour_payment_booking', ['tourBookingId'])
@Check(
  'payment_order_context',
  '(num_nonnulls("orderId", "retailCheckoutGroupId", "tourBookingId") = 1)',
)
@Check('payment_transactions_amountVnd_check', '("amountVnd" > 0)')
@Check(
  'payment_transactions_check',
  "(((status = 'initiated') AND (\"intentId\" IS NULL) AND (\"expiresAt\" IS NOT NULL)) OR ((status = 'settled') AND (\"intentId\" IS NOT NULL)) OR ((status = 'refund_pending') AND (type = 'refund')))",
)
@Check(
  'payment_transactions_provider_check',
  "(provider IN ('vietqr', 'vnpay', 'momo', 'sepay', 'manual_bank', 'cod'))",
)
@Check(
  'payment_transactions_status_check',
  "(status IN ('initiated', 'settled', 'refund_pending'))",
)
@Check(
  'payment_transactions_type_check',
  "(type IN ('deposit', 'balance', 'full', 'refund', 'top_up'))",
)
@ForeignKey('accounts', ['actorId'], ['id'], {
  name: 'payment_transactions_actorId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('payment_transactions', ['intentId'], ['id'], {
  name: 'payment_transactions_intentId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('orders', ['orderId'], ['id'], {
  name: 'payment_transactions_orderId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('retail_checkout_groups', ['retailCheckoutGroupId'], ['id'], {
  name: 'payment_transactions_retailCheckoutGroupId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('tour_bookings', ['tourBookingId'], ['id'], {
  name: 'payment_transactions_tourBookingId_fkey',
  onDelete: 'RESTRICT',
})
export class PaymentTransaction {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', nullable: true })
  orderId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  intentId!: string | null;

  @Column({ type: 'varchar', length: 16 })
  provider!: PaymentTransactionProvider;

  @Column({ type: 'varchar', length: 16 })
  type!: PaymentTransactionType;

  @Column({ type: 'varchar', length: 16 })
  status!: PaymentTransactionStatus;

  @Column({ type: 'bigint' })
  amountVnd!: string;

  @Column({ type: 'varchar', length: 80 })
  paymentRef!: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  externalEventId!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  expiresAt!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  actorId!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'uuid', nullable: true })
  retailCheckoutGroupId!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  checkoutJson!: unknown | null;

  @Column({ type: 'uuid', nullable: true })
  tourBookingId!: string | null;
}

export type PaymentCheckoutSessionStatus = 'ready' | 'failed';

/** Phiên thanh toán gọi cổng ngoài, gắn một-một với giao dịch thanh toán. */
@Entity('payment_checkout_sessions')
@Check('payment_checkout_sessions_status_check', "(status IN ('ready', 'failed'))")
@ForeignKey('payment_transactions', ['paymentTransactionId'], ['id'], {
  name: 'payment_checkout_sessions_paymentTransactionId_fkey',
  onDelete: 'RESTRICT',
})
export class PaymentCheckoutSession {
  @PrimaryColumn({ type: 'uuid' })
  paymentTransactionId!: string;

  @Column({ type: 'varchar', length: 16 })
  status!: PaymentCheckoutSessionStatus;

  @Column({ type: 'jsonb', nullable: true })
  checkoutJson!: unknown | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  errorCode!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

/** Ví của nhà vườn: số dư chờ giải ngân (ký quỹ), số dư khả dụng và tổng đã rút; tiền là BIGINT đồng. */
@Entity('farm_wallets')
@Check('farm_wallets_pendingEscrowVnd_check', '("pendingEscrowVnd" >= 0)')
@Check('farm_wallets_totalWithdrawnVnd_check', '("totalWithdrawnVnd" >= 0)')
@Check('farm_wallets_version_check', '(version > 0)')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'farm_wallets_artisanId_fkey',
  onDelete: 'RESTRICT',
})
export class FarmWallet {
  @PrimaryColumn({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'bigint', default: 0 })
  pendingEscrowVnd!: string;

  @Column({ type: 'bigint', default: 0 })
  availableBalanceVnd!: string;

  @Column({ type: 'bigint', default: 0 })
  totalWithdrawnVnd!: string;

  @Column({ type: 'int', default: 1 })
  version!: number;
}

/** Sổ ký quỹ append-only: mỗi dòng là một bút toán có khóa idempotency. */
@Entity('escrow_ledger')
@Unique('escrow_ledger_idempotencyKey_key', ['idempotencyKey'])
@Index('escrow_allocation', ['allocationId', 'sequence'])
@Index('retail_escrow_order', ['retailOrderId', 'sequence'])
@Index('tour_escrow_booking', ['tourBookingId', 'sequence'])
@Check('escrow_ledger_amountVnd_check', '("amountVnd" >= 0)')
@Check('escrow_ledger_balanceAfterVnd_check', '("balanceAfterVnd" >= 0)')
@Check(
  'escrow_ledger_entryType_check',
  "((\"entryType\") IN ('hold', 'freeze', 'unfreeze', 'release_farm', 'commission', 'refund_buyer', 'adjustment'))",
)
@Check(
  'escrow_order_context',
  '((("orderId" IS NOT NULL) AND ("allocationId" IS NOT NULL) AND ("retailOrderId" IS NULL) AND ("tourBookingId" IS NULL)) OR (("orderId" IS NULL) AND ("allocationId" IS NULL) AND ("retailOrderId" IS NOT NULL) AND ("tourBookingId" IS NULL)) OR (("orderId" IS NULL) AND ("allocationId" IS NULL) AND ("retailOrderId" IS NULL) AND ("tourBookingId" IS NOT NULL)))',
)
@ForeignKey('accounts', ['actorId'], ['id'], {
  name: 'escrow_ledger_actorId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('allocations', ['allocationId'], ['id'], {
  name: 'escrow_ledger_allocationId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('orders', ['orderId'], ['id'], {
  name: 'escrow_ledger_orderId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('payment_transactions', ['paymentId'], ['id'], {
  name: 'escrow_ledger_paymentId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('retail_orders', ['retailOrderId'], ['id'], {
  name: 'escrow_ledger_retailOrderId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('tour_bookings', ['tourBookingId'], ['id'], {
  name: 'escrow_ledger_tourBookingId_fkey',
  onDelete: 'RESTRICT',
})
export class EscrowLedgerEntry {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', nullable: true })
  orderId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  allocationId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  paymentId!: string | null;

  @Column({ type: 'varchar', length: 16 })
  entryType!: string;

  @Column({ type: 'bigint' })
  amountVnd!: string;

  @Column({ type: 'bigint' })
  balanceAfterVnd!: string;

  @Column({ type: 'uuid', nullable: true })
  actorId!: string | null;

  @Column({ type: 'varchar', length: 160 })
  idempotencyKey!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'bigint', generatedIdentity: 'ALWAYS' })
  @Generated('increment')
  sequence!: string;

  @Column({ type: 'uuid', nullable: true })
  retailOrderId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  tourBookingId!: string | null;
}

/** Yêu cầu chi trả cho nhà vườn qua ngân hàng. */
@Entity('payouts')
@Check('payouts_amountVnd_check', '("amountVnd" >= 100000)')
@ForeignKey('farm_wallets', ['artisanId'], ['artisanId'], {
  name: 'payouts_artisanId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['requestedById'], ['id'], {
  name: 'payouts_requestedById_fkey',
  onDelete: 'RESTRICT',
})
export class Payout {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'uuid' })
  requestedById!: string;

  @Column({ type: 'bigint' })
  amountVnd!: string;

  @Column({ type: 'jsonb' })
  bankSnapshot!: unknown;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

export type PayoutEventStatus = 'requested' | 'approved' | 'paid' | 'rejected';

/** Sự kiện chi trả (đã chi, thất bại...) kèm mã tham chiếu ngân hàng; append-only. */
@Entity('payout_events')
@Unique('payout_events_bankRefCode_key', ['bankRefCode'])
@Unique('payout_events_payoutId_status_key', ['payoutId', 'status'])
@Check(
  'payout_events_check',
  '((status <> \'paid\') OR (("bankRefCode" IS NOT NULL) AND ("paidAt" IS NOT NULL)))',
)
@Check('payout_events_status_check', "(status IN ('requested', 'approved', 'paid', 'rejected'))")
@ForeignKey('accounts', ['actorId'], ['id'], {
  name: 'payout_events_actorId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['approvedById'], ['id'], {
  name: 'payout_events_approvedById_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('payouts', ['payoutId'], ['id'], {
  name: 'payout_events_payoutId_fkey',
  onDelete: 'RESTRICT',
})
export class PayoutEvent {
  @PrimaryGeneratedColumn('identity', { type: 'bigint', generatedIdentity: 'ALWAYS' })
  id!: string;

  @Column({ type: 'uuid' })
  payoutId!: string;

  @Column({ type: 'varchar', length: 16 })
  status!: PayoutEventStatus;

  @Column({ type: 'uuid' })
  actorId!: string;

  @Column({ type: 'uuid', nullable: true })
  approvedById!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  bankRefCode!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  paidAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

export type InvoiceType = 'pro_forma' | 'payment_receipt' | 'vat_request';

/** Chứng từ/hóa đơn của đơn hàng hoặc giao dịch thanh toán. */
@Entity('invoices')
@Unique('invoices_invoiceNumber_key', ['invoiceNumber'])
@Unique('invoices_paymentId_key', ['paymentId'])
@Index('invoice_order_kind', ['orderId', 'type'], { unique: true, where: '("paymentId" IS NULL)' })
@Check('invoices_amountVnd_check', '("amountVnd" >= 0)')
@Check('invoices_type_check', "(type IN ('pro_forma', 'payment_receipt', 'vat_request'))")
@ForeignKey('orders', ['orderId'], ['id'], { name: 'invoices_orderId_fkey', onDelete: 'RESTRICT' })
@ForeignKey('payment_transactions', ['paymentId'], ['id'], {
  name: 'invoices_paymentId_fkey',
  onDelete: 'RESTRICT',
})
export class Invoice {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'bigint', generatedIdentity: 'ALWAYS' })
  @Generated('increment')
  invoiceNumber!: string;

  @Column({ type: 'uuid' })
  orderId!: string;

  @Column({ type: 'uuid', nullable: true })
  paymentId!: string | null;

  @Column({ type: 'varchar', length: 20 })
  type!: InvoiceType;

  @Column({ type: 'bigint' })
  amountVnd!: string;

  @Column({ type: 'jsonb' })
  snapshot!: unknown;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

/** Tài khoản ngân hàng khách khai để nhận tiền hoàn. */
@Entity('refund_accounts')
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'refund_accounts_accountId_fkey',
  onDelete: 'CASCADE',
})
export class RefundAccount {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'refund_accounts_pkey' })
  accountId!: string;

  @Column({ type: 'varchar', length: 32 })
  bankCode!: string;

  @Column({ type: 'varchar', length: 40 })
  accountNumber!: string;

  @Column({ type: 'varchar', length: 120 })
  accountHolder!: string;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}

export type RefundMethod = 'bank_transfer' | 'gateway';

/**
 * Khoản hoàn đã chi cho một giao dịch `refund_pending`; append-only. Giao dịch gốc không đổi trạng thái:
 * có dòng ở đây nghĩa là đã hoàn.
 */
@Entity('refund_payouts')
@Unique('refund_payouts_paymentId_key', ['paymentId'])
@Check('refund_payouts_method_check', "(method IN ('bank_transfer', 'gateway'))")
@Check(
  'refund_payouts_account_check',
  '(((method = \'gateway\') AND (num_nonnulls("bankCode", "accountNumber", "accountHolder") = 0)) OR ((method = \'bank_transfer\') AND (num_nonnulls("bankCode", "accountNumber", "accountHolder") = 3)))',
)
@ForeignKey('payment_transactions', ['paymentId'], ['id'], {
  name: 'refund_payouts_paymentId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['paidById'], ['id'], {
  name: 'refund_payouts_paidById_fkey',
  onDelete: 'RESTRICT',
})
export class RefundPayout {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'refund_payouts_pkey' })
  id!: string;

  @Column({ type: 'uuid' })
  paymentId!: string;

  @Column({ type: 'varchar', length: 16 })
  method!: RefundMethod;

  @Column({ type: 'varchar', length: 120 })
  bankReference!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note!: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  bankCode!: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  accountNumber!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  accountHolder!: string | null;

  @Column({ type: 'uuid' })
  paidById!: string;

  @Column({ type: 'timestamptz' })
  paidAt!: Date;
}
