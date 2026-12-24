import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { CleanDemoCopy1796200400000 } from '../../apps/api/dist/database/migrations/1796200400000-clean-demo-copy.js';
import { databaseOptions } from '../../apps/api/dist/database/options.js';
import { isolatedTestDatabase } from './helpers.mjs';

let db, isolated, accountId;

beforeAll(async () => {
  isolated = await isolatedTestDatabase();
  db = await new DataSource(databaseOptions(isolated.url)).initialize();
  await db.runMigrations();
  [{ id: accountId }] = await db.query(
    `INSERT INTO accounts (email, "passwordHash", "fullName", phone, role, status, organization)
     VALUES ('a@test.example', 'x', 'Người thử', '0900000000', 'member', 'active', 'Sự kiện Bốn Mùa (demo)')
     RETURNING id`,
  );
});
afterAll(async () => {
  await db?.destroy();
  await isolated?.close();
});

it('làm sạch nhãn demo ở mọi nơi chép lại, giữ nội dung người dùng tự viết, chạy lại không đổi', async () => {
  const old = 'Demo mở rộng: hoa cúc cho hội nghị 1';
  const custom = 'Demo mở rộng: tiệc cưới của tôi';
  const insert = (title, body) =>
    db.query('INSERT INTO notifications ("accountId", type, title, body) VALUES ($1, $2, $3, $4)', [
      accountId,
      'review.created',
      title,
      body,
    ]);
  await insert(`Đơn mới: ${old}`, `Đơn sỉ 100 cành · ${old}`);
  await insert(custom, `Khách viết "${old}" trong ghi chú`);

  const migration = new CleanDemoCopy1796200400000();
  const runner = db.createQueryRunner();
  try {
    for (let run = 0; run < 2; run += 1) {
      await migration.up(runner);
      expect(
        await db.query('SELECT title, body FROM notifications ORDER BY title = $1', [custom]),
      ).toEqual([
        {
          title: 'Đơn mới: Hoa cúc cho hội nghị 1',
          body: 'Đơn sỉ 100 cành · Hoa cúc cho hội nghị 1',
        },
        { title: custom, body: `Khách viết "${old}" trong ghi chú` },
      ]);
      const [account] = await db.query('SELECT organization FROM accounts WHERE id = $1', [
        accountId,
      ]);
      expect(account.organization).toBe('Sự kiện Bốn Mùa');
    }
  } finally {
    await runner.release();
  }
});
