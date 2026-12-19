import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/** Hội thoại giữa khách và nhà vườn theo ngữ cảnh (yêu cầu, đơn, sản phẩm...). */
@Entity('conversations')
@Unique('conversations_contextType_contextId_buyerId_artisanId_key', [
  'contextType',
  'contextId',
  'buyerId',
  'artisanId',
])
@Index('conversations_buyer', ['buyerId', 'lastMessageAt'])
@Index('conversations_farm', ['artisanId', 'lastMessageAt'])
@Check(
  'conversation_retail_order_context',
  '((NOT "retailOrder") OR (("contextType") = \'order_thread\'))',
)
@Check(
  'conversations_check',
  '((("contextType") <> \'farm_inquiry\') OR ("contextId" = "artisanId"))',
)
@Check(
  'conversations_contextType_check',
  "((\"contextType\") IN ('farm_inquiry', 'rfq_thread', 'order_thread', 'dispute_thread'))",
)
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'conversations_artisanId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['buyerId'], ['id'], {
  name: 'conversations_buyerId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('disputes', ['disputeId'], ['id'], { name: 'conversations_disputeId_fkey' })
@ForeignKey('orders', ['orderId'], ['id'], { name: 'conversations_orderId_fkey' })
@ForeignKey('quotation_requests', ['requestId'], ['id'], { name: 'conversations_requestId_fkey' })
@ForeignKey('retail_orders', ['retailOrderId'], ['id'], {
  name: 'conversations_retailOrderId_fkey',
})
export class Conversation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 16 })
  contextType!: string;

  @Column({ type: 'uuid' })
  contextId!: string;

  @Column({ type: 'uuid' })
  buyerId!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  /** Cột sinh sẵn (`GENERATED ALWAYS … STORED`), chỉ đọc: không ghi từ ứng dụng. */
  @Column({
    type: 'uuid',
    nullable: true,
    insert: false,
    update: false,
    generatedType: 'STORED',
    asExpression: `CASE WHEN "contextType" = 'rfq_thread' THEN "contextId" END`,
  })
  requestId!: string | null;

  /** Cột sinh sẵn (`GENERATED ALWAYS … STORED`), chỉ đọc: không ghi từ ứng dụng. */
  @Column({
    type: 'uuid',
    nullable: true,
    insert: false,
    update: false,
    generatedType: 'STORED',
    asExpression: `CASE WHEN "contextType" = 'dispute_thread' THEN "contextId" END`,
  })
  disputeId!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastMessageAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'boolean', default: false })
  retailOrder!: boolean;

  /** Cột sinh sẵn (`GENERATED ALWAYS … STORED`), chỉ đọc: không ghi từ ứng dụng. */
  @Column({
    type: 'uuid',
    nullable: true,
    insert: false,
    update: false,
    generatedType: 'STORED',
    asExpression: `CASE WHEN "contextType" = 'order_thread' AND NOT "retailOrder" THEN "contextId" END`,
  })
  orderId!: string | null;

  /** Cột sinh sẵn (`GENERATED ALWAYS … STORED`), chỉ đọc: không ghi từ ứng dụng. */
  @Column({
    type: 'uuid',
    nullable: true,
    insert: false,
    update: false,
    generatedType: 'STORED',
    asExpression: `CASE WHEN "contextType" = 'order_thread' AND "retailOrder" THEN "contextId" END`,
  })
  retailOrderId!: string | null;
}

/** Tin nhắn trong hội thoại; có thể sửa hoặc thu hồi. */
@Entity('messages')
@Index('messages_thread_order', ['conversationId', 'createdAt', 'id'])
@Check('messages_body_check', '(length(body) <= 4000)')
@ForeignKey('conversations', ['conversationId'], ['id'], {
  name: 'messages_conversationId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['senderId'], ['id'], {
  name: 'messages_senderId_fkey',
  onDelete: 'RESTRICT',
})
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  conversationId!: string;

  @Column({ type: 'uuid' })
  senderId!: string;

  @Column({ type: 'varchar', length: 16 })
  senderRole!: string;

  @Column({ type: 'text' })
  body!: string;

  @Column({ type: 'jsonb', nullable: true })
  cardJson!: unknown | null;

  @Column({ type: 'timestamptz', nullable: true })
  editedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  recalledAt!: Date | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'int', default: 1 })
  version!: number;
}

/** Lịch sử chỉnh sửa của tin nhắn. */
@Entity('message_revisions')
@ForeignKey('messages', ['messageId'], ['id'], {
  name: 'message_revisions_messageId_fkey',
  onDelete: 'RESTRICT',
})
export class MessageRevision {
  @PrimaryColumn({ type: 'uuid' })
  messageId!: string;

  @PrimaryColumn({ type: 'int' })
  version!: number;

  @Column({ type: 'text' })
  body!: string;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}

/** Mốc đã đọc của từng tài khoản trong hội thoại. */
@Entity('conversation_reads')
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'conversation_reads_accountId_fkey',
  onDelete: 'CASCADE',
})
@ForeignKey('conversations', ['conversationId'], ['id'], {
  name: 'conversation_reads_conversationId_fkey',
  onDelete: 'CASCADE',
})
export class ConversationRead {
  @PrimaryColumn({ type: 'uuid' })
  conversationId!: string;

  @PrimaryColumn({ type: 'uuid' })
  accountId!: string;

  @Column({ type: 'timestamptz' })
  lastReadAt!: Date;
}
