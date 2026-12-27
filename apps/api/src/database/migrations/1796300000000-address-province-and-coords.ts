import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Bổ sung Tỉnh/Thành phố và tọa độ bản đồ tùy chọn cho địa chỉ giao hàng đã lưu. */
export class AddressProvinceAndCoords1796300000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE saved_addresses
        ADD COLUMN province varchar(100) NOT NULL DEFAULT '',
        ALTER COLUMN district SET DEFAULT '',
        ADD COLUMN lat decimal(9,6),
        ADD COLUMN lng decimal(9,6),
        ADD CONSTRAINT saved_addresses_coords_pair CHECK (((lat IS NULL) = (lng IS NULL))),
        ADD CONSTRAINT saved_addresses_lat_range CHECK (((lat IS NULL) OR ((lat >= ('-90'::integer)::numeric) AND (lat <= (90)::numeric)))),
        ADD CONSTRAINT saved_addresses_lng_range CHECK (((lng IS NULL) OR ((lng >= ('-180'::integer)::numeric) AND (lng <= (180)::numeric))))
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE saved_addresses
        DROP CONSTRAINT saved_addresses_lng_range,
        DROP CONSTRAINT saved_addresses_lat_range,
        DROP CONSTRAINT saved_addresses_coords_pair,
        DROP COLUMN lng,
        DROP COLUMN lat,
        ALTER COLUMN district DROP DEFAULT,
        DROP COLUMN province
    `);
  }
}
