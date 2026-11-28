import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommercialRfqLines1795736900000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE quotation_requests ALTER COLUMN "receiveMethod" TYPE varchar(24),
        ADD CONSTRAINT rfq_receive_method CHECK ("receiveMethod" IN ('pickup','delivery','farm_delivery','cooperative_cold_truck','3pl')),
        ADD COLUMN "deliveryTimeSlot" varchar(11) CHECK ("deliveryTimeSlot" IN ('04:00-07:00','08:00-11:00','14:00-17:00','18:00-21:00'));
      ALTER TABLE allocations ADD COLUMN "valuationVnd" bigint CHECK ("valuationVnd" > 0);
      CREATE TABLE rfq_line_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "requestId" uuid NOT NULL REFERENCES quotation_requests(id) ON DELETE CASCADE,
        "lineIndex" int NOT NULL CHECK ("lineIndex" BETWEEN 0 AND 19),
        "categoryId" uuid NOT NULL REFERENCES flower_categories(id) ON DELETE RESTRICT,
        "productId" uuid REFERENCES products(id) ON DELETE RESTRICT,
        "variantId" uuid REFERENCES product_variants(id) ON DELETE RESTRICT,
        title varchar(150) NOT NULL,
        quantity int NOT NULL CHECK (quantity > 0),
        unit varchar(8) NOT NULL CHECK (unit IN ('canh','bo','chau','lang','cay','hop')),
        "specNote" text,
        UNIQUE ("requestId","lineIndex")
      );
      CREATE TABLE bid_line_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "bidId" uuid NOT NULL REFERENCES bids(id) ON DELETE CASCADE,
        "rfqLineItemId" uuid NOT NULL REFERENCES rfq_line_items(id) ON DELETE RESTRICT,
        "unitPrice" bigint NOT NULL CHECK ("unitPrice" BETWEEN 1 AND 100000000),
        "maxQuantity" int NOT NULL CHECK ("maxQuantity" > 0),
        "batchId" uuid REFERENCES batches(id) ON DELETE RESTRICT,
        notes varchar(500),
        UNIQUE ("bidId","rfqLineItemId")
      );
      CREATE TABLE bid_revision_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "bidId" uuid NOT NULL UNIQUE REFERENCES bids(id) ON DELETE RESTRICT,
        "bidVersion" int NOT NULL,
        "targetDeliverableOn" date,
        note varchar(500),
        reason varchar(500),
        status varchar(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
        "createdAt" timestamptz NOT NULL,
        "respondedAt" timestamptz
      );
      CREATE TABLE bid_revision_prices (
        "revisionId" uuid NOT NULL REFERENCES bid_revision_requests(id) ON DELETE CASCADE,
        "rfqLineItemId" uuid NOT NULL REFERENCES rfq_line_items(id) ON DELETE RESTRICT,
        "targetUnitPrice" bigint NOT NULL CHECK ("targetUnitPrice" BETWEEN 1 AND 100000000),
        PRIMARY KEY ("revisionId","rfqLineItemId")
      );

      INSERT INTO rfq_line_items ("requestId","lineIndex","categoryId","productId",title,quantity,unit,"specNote")
      SELECT id,0,"categoryId","referenceProductId",title,quantity,unit,specification
      FROM quotation_requests WHERE "categoryId" IS NOT NULL AND title IS NOT NULL
        AND quantity IS NOT NULL AND unit IS NOT NULL;
      INSERT INTO bid_line_items ("bidId","rfqLineItemId","unitPrice","maxQuantity",notes)
      SELECT b.id,l.id,b."unitPrice",b.quantity,b.note
      FROM bids b JOIN rfq_line_items l ON l."requestId" = b."requestId" AND l."lineIndex" = 0;

      CREATE FUNCTION sync_rfq_summary_line() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."categoryId" IS NOT NULL AND NEW.title IS NOT NULL AND NEW.quantity IS NOT NULL AND NEW.unit IS NOT NULL THEN
          INSERT INTO rfq_line_items ("requestId","lineIndex","categoryId","productId",title,quantity,unit,"specNote")
          VALUES (NEW.id,0,NEW."categoryId",NEW."referenceProductId",NEW.title,NEW.quantity,NEW.unit,NEW.specification)
          ON CONFLICT ("requestId","lineIndex") DO UPDATE SET
            "categoryId" = EXCLUDED."categoryId", "productId" = EXCLUDED."productId",
            title = EXCLUDED.title, quantity = EXCLUDED.quantity, unit = EXCLUDED.unit, "specNote" = EXCLUDED."specNote"
          WHERE (rfq_line_items."categoryId",rfq_line_items."productId",rfq_line_items.title,rfq_line_items.quantity,rfq_line_items.unit,rfq_line_items."specNote")
            IS DISTINCT FROM (EXCLUDED."categoryId",EXCLUDED."productId",EXCLUDED.title,EXCLUDED.quantity,EXCLUDED.unit,EXCLUDED."specNote");
        ELSIF NEW.status = 'draft' THEN
          DELETE FROM rfq_line_items WHERE "requestId" = NEW.id AND "lineIndex" = 0;
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER rfq_summary_line AFTER INSERT OR UPDATE OF "categoryId","referenceProductId",title,quantity,unit,specification
        ON quotation_requests FOR EACH ROW EXECUTE FUNCTION sync_rfq_summary_line();
      CREATE FUNCTION sync_bid_summary_line() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (SELECT count(*) FROM rfq_line_items WHERE "requestId" = NEW."requestId") = 1 THEN
          INSERT INTO bid_line_items ("bidId","rfqLineItemId","unitPrice","maxQuantity",notes)
          SELECT NEW.id,l.id,NEW."unitPrice",NEW.quantity,NEW.note FROM rfq_line_items l WHERE l."requestId" = NEW."requestId"
          ON CONFLICT ("bidId","rfqLineItemId") DO UPDATE SET
            "unitPrice" = EXCLUDED."unitPrice","maxQuantity" = EXCLUDED."maxQuantity",notes = EXCLUDED.notes;
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER bid_summary_line AFTER INSERT OR UPDATE OF "unitPrice",quantity,note
        ON bids FOR EACH ROW EXECUTE FUNCTION sync_bid_summary_line();
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE allocations DROP COLUMN "valuationVnd";
      DROP TRIGGER bid_summary_line ON bids;
      DROP TRIGGER rfq_summary_line ON quotation_requests;
      DROP FUNCTION sync_bid_summary_line(), sync_rfq_summary_line();
      DROP TABLE bid_revision_prices,bid_revision_requests,bid_line_items,rfq_line_items;
      ALTER TABLE quotation_requests DROP CONSTRAINT rfq_receive_method, DROP COLUMN "deliveryTimeSlot";
      UPDATE quotation_requests SET "receiveMethod" = 'delivery' WHERE "receiveMethod" IN ('farm_delivery','cooperative_cold_truck','3pl');
      ALTER TABLE quotation_requests ALTER COLUMN "receiveMethod" TYPE varchar(12);
    `);
  }
}
