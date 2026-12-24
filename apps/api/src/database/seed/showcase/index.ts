import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { FixedClock } from '../../../common/clock.js';
import { TwoFactorService } from '../../../modules/auth/two-factor.service.js';
import { CommunityService, NEWS_OWNER } from '../../../modules/community/community.service.js';
import { LandmarksService } from '../../../modules/village-map/landmarks.service.js';
import { ApplicationMetadata } from '../../metadata.entity.js';
import { withSeedClock } from '../seed-clock.js';
import { LANDMARKS, SHOWCASE_NEWS } from './content.js';
import { DEMO_DOMAIN, ShowcaseContext, rng } from './context.js';
import { holdOpenCases, planLive, planMissingRetail } from './live.js';
import { openVisits, planHistory } from './market.js';
import {
  assertBase,
  backdateExistingDemo,
  createFarmOperations,
  createFarms,
  createMissingBatches,
  createPeople,
} from './people.js';
import { runTimeline } from './timeline.js';
import { createTours } from './tours.js';

const KEY = 'demo-showcase-v1';

/** Buổi tham quan mở bán trước chừng này ngày. */
const VISIT_DAYS = 45;

/**
 * Bộ trình diễn: khoảng 50 khách, 4 vườn mới và 13 tháng giao dịch sỉ, lẻ, tham quan cùng các ca đang mở ở
 * mọi trạng thái. Mọi bước đi qua service nghiệp vụ với đồng hồ seed nên ví, ký quỹ, hóa đơn và điểm đánh giá
 * khớp nhau. `scale` thu nhỏ khối lượng lịch sử khi thử.
 */
export async function seedShowcase(
  app: INestApplication,
  clock: FixedClock,
  password: string,
  log: (message: string) => void,
  scale = 1,
): Promise<void> {
  const db = app.get(DataSource);
  const meta = db.getRepository(ApplicationMetadata);
  if (await meta.existsBy({ key: KEY })) {
    log('Đã có bộ trình diễn, bỏ qua.');
    return;
  }
  const ctx = new ShowcaseContext(app, clock, rng(20261224), log);
  await assertBase(ctx);
  await quietly(ctx, async () => {
    await backdateExistingDemo(ctx);
    log('Tạo tài khoản và nhà vườn...');
    await createPeople(ctx, password);
    await ctx.load();
    await createFarms(ctx, password);
    clock.set(ctx.now);
    await ctx.load();
    await createFarmOperations(ctx, password);
    await createMissingBatches(ctx);
    ctx.setClock(395, 9);
    await createTours(ctx);
    await ctx.load();
    log(`Dựng lịch sử với ${ctx.farms.length} vườn và ${ctx.buyers.length} khách...`);
    let failures = await runTimeline(ctx, await planHistory(ctx, scale));
    log('Dựng các ca đang mở...');
    failures += await runTimeline(ctx, await planLive(ctx), { clampToNow: true });
    await createVillageContent(ctx);
    clock.set(ctx.now);
    await openVisits(ctx, VISIT_DAYS);
    await holdOpenCases(ctx);
    await settleAppearance(ctx);
    log(
      failures
        ? `Có ${failures} câu chuyện dừng sớm, xem các dòng "!" ở trên.`
        : 'Mọi câu chuyện chạy hết.',
    );
  });
  await meta.save({ key: KEY, value: ctx.now.toISOString() });
}

/** Làm tươi bộ trình diễn đã có: thêm đơn lẻ ở bước đang thiếu, mở thêm buổi tham quan, nối dài hạn. */
export async function refreshShowcase(
  app: INestApplication,
  clock: FixedClock,
  log: (message: string) => void,
): Promise<void> {
  const db = app.get(DataSource);
  if (!(await db.getRepository(ApplicationMetadata).existsBy({ key: KEY })))
    throw new Error('Chưa có bộ trình diễn. Chạy --showcase trước.');
  const ctx = new ShowcaseContext(app, clock, rng(Math.floor(clock.now().getTime() / 1000)), log);
  await quietly(ctx, async () => {
    await ctx.load();
    const entries = await planMissingRetail(ctx);
    await runTimeline(ctx, entries, { clampToNow: true });
    const visits = await openVisits(ctx, VISIT_DAYS);
    await holdOpenCases(ctx);
    log(`Đã thêm ${entries.length} đơn lẻ hoặc giỏ hàng và ${visits} buổi tham quan.`);
  });
}

/**
 * Chạy phần seed mà không để lại rác: không gửi thư, không báo cho tài khoản thật, thông báo cũ coi như đã
 * đọc. Bước xác thực lại của chủ vườn và tài chính được bỏ qua chỉ trong tiến trình seed này.
 */
async function quietly(ctx: ShowcaseContext, work: () => Promise<void>): Promise<void> {
  const { app, db, clock, now } = ctx;
  const ids = async (table: string): Promise<string[]> =>
    (await db.query(`SELECT id FROM ${table}`)).map(({ id }: { id: string }) => id);
  const [notifications, outbox] = [await ids('notifications'), await ids('notification_outbox')];
  const factor = app.get(TwoFactorService) as unknown as Record<string, unknown>;
  factor.requireStepUp = () => Promise.resolve();
  try {
    await withSeedClock(db, clock, work);
  } finally {
    delete factor.requireStepUp;
    clock.set(now);
    await db.query('DELETE FROM notification_outbox WHERE NOT (id = ANY($1::uuid[]))', [outbox]);
    await db.query(
      `DELETE FROM notifications n USING accounts a WHERE a.id = n."accountId" AND NOT (n.id = ANY($1::uuid[]))
        AND (a.email NOT LIKE $2 OR n."createdAt" < $3::timestamptz - interval '60 days')`,
      [notifications, `%${DEMO_DOMAIN}`, now],
    );
    await db.query(
      `UPDATE notifications SET "readAt" = "createdAt" + interval '3 hours'
        WHERE NOT (id = ANY($1::uuid[])) AND "readAt" IS NULL AND "createdAt" < $2::timestamptz - interval '3 days'`,
      [notifications, now],
    );
  }
}

/** Những dấu vết chỉ do dựng dữ liệu một lượt mà có: giá chưa đổi cả năm, hồ sơ vừa sửa, hộp thư chưa ai mở. */
async function settleAppearance(ctx: ShowcaseContext): Promise<void> {
  const { db, now } = ctx;
  const demo = `%${DEMO_DOMAIN}`;
  await db.query(
    `UPDATE products p SET "priceUpdatedAt" = $1::timestamptz - (2 + mod(abs(hashtext(p.id::text)), 38)) * interval '1 day'
      FROM artisan_profiles f JOIN accounts a ON a.id = f."accountId"
      WHERE f.id = p."artisanId" AND a.email LIKE $2 AND p."priceUpdatedAt" < $1::timestamptz - interval '40 days'`,
    [now, demo],
  );
  await db.query(
    `UPDATE artisan_profiles f SET "updatedAt" = COALESCE(f."reviewedAt", f."createdAt")
      FROM accounts a WHERE a.id = f."accountId" AND a.email LIKE $1 AND f.status IN ('pending','rejected')`,
    [demo],
  );
  // Tin đăng rồi để nguyên thì không ghi thêm dòng "Cập nhật" bằng ngày dựng dữ liệu.
  await db.query(
    `UPDATE news_posts SET "updatedAt" = COALESCE("publishedAt", "createdAt") WHERE title = ANY($1)`,
    [SHOWCASE_NEWS.map(({ title }) => title)],
  );
  // Tin có sẵn đã hết thời gian áp dụng thì bỏ ghim, nhường đầu danh sách cho tin đang có hiệu lực.
  await db.query(
    `UPDATE news_posts n SET pinned = false WHERE n.pinned AND n."effectiveTo" < $1
      AND EXISTS (SELECT 1 FROM application_metadata m WHERE m.key = 'ai:news:' || n.id)`,
    [now],
  );
  // Ban quản lý và nhân viên vườn đã xem các hội thoại cũ; tin của hai ngày gần nhất vẫn là tin mới.
  await db.query(
    `INSERT INTO conversation_reads ("conversationId", "accountId", "lastReadAt")
      SELECT c.id, viewer.id, $1::timestamptz - interval '2 days'
        FROM conversations c JOIN accounts b ON b.id = c."buyerId" AND b.email LIKE $2
        JOIN accounts viewer ON viewer.role IN ('coordinator','moderator','super_admin','admin')
          AND c."contextType" IN ('order_thread','dispute_thread')
          OR viewer.id IN (SELECT s."accountId" FROM farm_staff s WHERE s."artisanId" = c."artisanId" AND s."revokedAt" IS NULL)
      ON CONFLICT ("conversationId", "accountId")
        DO UPDATE SET "lastReadAt" = GREATEST(conversation_reads."lastReadAt", EXCLUDED."lastReadAt")`,
    [now, demo],
  );
}

async function createVillageContent(ctx: ShowcaseContext): Promise<void> {
  const community = ctx.app.get(CommunityService);
  const moderator = ctx.operator('moderator');
  for (const seed of [...SHOWCASE_NEWS].sort((a, b) => b.daysAgo - a.daysAgo)) {
    ctx.setClock(seed.daysAgo, 8);
    const post = await community.create(moderator, {
      title: seed.title,
      category: seed.category,
      scope: seed.scope,
      body: seed.body,
      effectiveFrom: seed.lasts ? ctx.day(seed.daysAgo) : null,
      effectiveTo: seed.lasts ? ctx.day(seed.daysAgo - seed.lasts) : null,
    });
    await ctx.images.replace(NEWS_OWNER, post.id, [ctx.images.byId(seed.asset)], 'public');
    if (seed.state === 'draft') continue;
    ctx.setClock(seed.daysAgo, 9);
    await community.publish(post.id);
    if (seed.state === 'pinned') await community.pin(post.id, true);
    if (seed.state === 'removed') await community.remove(post.id);
  }
  const landmarks = ctx.app.get(LandmarksService);
  for (const { hidden, ...seed } of LANDMARKS) {
    const created = await landmarks.create(moderator, { ...seed, confirmOutside: true });
    if (hidden) await landmarks.setStatus(moderator, created!.id, created!.version ?? 1, 'hidden');
  }
}
