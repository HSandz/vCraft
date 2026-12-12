import pg from 'pg';
import { e2eDatabaseUrl } from '../../scripts/e2e-database.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { test as base } from '@playwright/test';

export const test = base.extend<{ resetDemoRfqLimit: void }>({
  resetDemoRfqLimit: [
    async ({ baseURL }, use) => {
      if (!baseURL) throw new Error('Thiếu URL máy chủ E2E.');
      // Hai tài khoản demo được dùng lại giữa các kịch bản độc lập. Đặt lại đúng quota của
      // các tài khoản này trên CSDL E2E riêng. Ca kiểm tra rate limiter dùng tài khoản mới.
      const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
      await client.connect();
      try {
        const { rows } = await client.query(
          "SELECT id FROM accounts WHERE role = 'member' AND email LIKE '%@demo.vbloom.example'",
        );
        const keys = rows.map(({ id }: { id: string }) =>
          createHash('sha256').update(`rfq-send:${id}`).digest('hex'),
        );
        await client.query('DELETE FROM rate_limit_buckets WHERE key = ANY($1)', [keys]);
      } finally {
        await client.end();
      }
      await use();
    },
    { auto: true },
  ],
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use) => {
    const [a, b, c] = randomBytes(3);
    await use({ ...extraHTTPHeaders, 'X-Forwarded-For': `10.${a}.${b}.${c}` });
  },
});

/** Mốc lưu đơn lịch sử cho ca tương thích quy trình có trước thanh toán và PoD. */
export async function markHistoricalOrder(id: string) {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    await client.query('UPDATE orders SET status = NULL, "depositDueAt" = NULL WHERE id = $1', [
      id,
    ]);
  } finally {
    await client.end();
  }
}
