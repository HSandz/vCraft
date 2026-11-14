import type { MigrationInterface, QueryRunner } from 'typeorm';

const fields = [
  'categoryId',
  'title',
  'specification',
  'quantity',
  'unit',
  'neededOn',
  'bidDeadline',
  'receiveMethod',
  'scope',
  'contactName',
  'contactPhone',
  'contactEmail',
];

export class IncompleteQuotationDrafts1794786400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    for (const field of fields)
      await runner.query(`ALTER TABLE quotation_requests ALTER COLUMN "${field}" DROP NOT NULL`);
    await runner.query(
      `ALTER TABLE quotation_requests ADD CONSTRAINT complete_sent_request CHECK ("sentAt" IS NULL OR (${fields.map((f) => `"${f}" IS NOT NULL`).join(' AND ')}))`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    // Refuse rollback when incomplete drafts exist rather than delete user data.
    for (const field of fields)
      await runner.query(`ALTER TABLE quotation_requests ALTER COLUMN "${field}" SET NOT NULL`);
    await runner.query('ALTER TABLE quotation_requests DROP CONSTRAINT complete_sent_request');
  }
}
