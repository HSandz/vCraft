import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommercialMessaging1795736800000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE conversations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "contextType" varchar(16) NOT NULL CHECK ("contextType" IN ('farm_inquiry','rfq_thread','order_thread','dispute_thread')),
        "contextId" uuid NOT NULL,
        "buyerId" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "artisanId" uuid NOT NULL REFERENCES artisan_profiles(id) ON DELETE RESTRICT,
        "requestId" uuid GENERATED ALWAYS AS (CASE WHEN "contextType" = 'rfq_thread' THEN "contextId" END) STORED REFERENCES quotation_requests(id),
        "orderId" uuid GENERATED ALWAYS AS (CASE WHEN "contextType" = 'order_thread' THEN "contextId" END) STORED REFERENCES orders(id),
        "disputeId" uuid GENERATED ALWAYS AS (CASE WHEN "contextType" = 'dispute_thread' THEN "contextId" END) STORED REFERENCES disputes(id),
        "lastMessageAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CHECK ("contextType" <> 'farm_inquiry' OR "contextId" = "artisanId"),
        UNIQUE ("contextType","contextId","buyerId","artisanId")
      );
      CREATE INDEX conversations_buyer ON conversations ("buyerId","lastMessageAt" DESC);
      CREATE INDEX conversations_farm ON conversations ("artisanId","lastMessageAt" DESC);
      CREATE TABLE messages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "conversationId" uuid NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
        "senderId" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "senderRole" varchar(16) NOT NULL,
        body text NOT NULL CHECK (length(body) <= 4000),
        "cardJson" jsonb,
        "editedAt" timestamptz,
        "recalledAt" timestamptz,
        "createdAt" timestamptz NOT NULL,
        version int NOT NULL DEFAULT 1
      );
      CREATE INDEX messages_thread_order ON messages ("conversationId","createdAt" DESC,id DESC);
      CREATE TABLE message_revisions (
        "messageId" uuid NOT NULL REFERENCES messages(id) ON DELETE RESTRICT,
        version int NOT NULL,
        body text NOT NULL,
        "createdAt" timestamptz NOT NULL,
        PRIMARY KEY ("messageId",version)
      );
      CREATE TABLE conversation_reads (
        "conversationId" uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        "accountId" uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        "lastReadAt" timestamptz NOT NULL,
        PRIMARY KEY ("conversationId","accountId")
      );
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE conversation_reads, message_revisions, messages, conversations');
  }
}
