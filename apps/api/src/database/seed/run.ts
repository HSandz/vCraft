import { refreshDemoVisits, seedCommercialPhase4 } from './commercial-phase4.js';
import { seedCommercialPhase3 } from './commercial-phase3.js';
import { seedRecoveryCases } from './recovery.js';
import { randomBytes } from 'node:crypto';
import { seedCommercialPhase2 } from './commercial-phase2.js';
import { rm } from 'node:fs/promises';
import { DataSource, Not } from 'typeorm';
import { createApp } from '../../app.js';
import { FixedClock } from '../../common/clock.js';
import { MediaService } from '../../modules/media/media.service.js';
import { loadConfig } from '../../config.js';
import { entities } from '../entities.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { seedBase } from './base.js';
import { DEMO_PASSWORD, seedDemo } from './demo.js';
import { enrichDemo } from './enrich.js';
import { seedDemoHistory } from './history.js';
import { seedLandmarks } from './landmarks.js';
import { refreshShowcase, seedShowcase } from './showcase/index.js';

/**
 * Lệnh khởi tạo dữ liệu (QT-TK-07).
 *   npm run db:seed                  tài khoản BQL và phân loại hoa (idempotent)
 *   npm run db:seed -- --demo        thêm dữ liệu demo; từ chối nếu đã có dữ liệu demo
 *   npm run db:seed -- --demo --force   xóa dữ liệu nghiệp vụ và ảnh rồi dựng lại demo
 *   npm run db:seed -- --enrich-demo   bổ sung demo/ảnh Sunburst, giữ dữ liệu hiện có
 *   npm run db:seed -- --showcase      thêm bộ trình diễn 13 tháng lên bộ demo đã có (chạy một lần)
 *   npm run db:seed -- --refresh-showcase   thêm lại các bước đơn lẻ đã trôi và nối dài hạn
 */
process.env.TZ = 'UTC';
const args = new Set(process.argv.slice(2));
if (args.has('--enrich-demo') && args.has('--force')) {
  throw new Error('--enrich-demo không dùng cùng --force: lệnh bổ sung không được xóa dữ liệu.');
}
const config = loadConfig({ ...process.env, NODE_ENV: 'test' });
const refresh = args.has('--refresh-demo');
if (
  refresh &&
  (args.size !== 1 ||
    config.objectStorage ||
    process.env.NODE_ENV === 'production' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(config.databaseUrl).hostname))
) {
  throw new Error('--refresh-demo chỉ chạy riêng trên CSDL demo cục bộ.');
}
const showcase = args.has('--showcase') || args.has('--refresh-showcase');
if (args.has('--refresh-showcase') && args.size !== 1) {
  throw new Error('--refresh-showcase phải chạy riêng.');
}
// Mã nhận hàng được niêm phong bằng khóa này: khóa lạ làm máy chủ không mở được mã của đơn đang giao.
if (showcase && config.objectStorage && !config.twoFactorKey) {
  throw new Error('Đặt TWO_FACTOR_KEY trùng với máy chủ trước khi dựng bộ trình diễn trực tuyến.');
}
const adminEmail = process.env.ADMIN_EMAIL;
const adminPassword = process.env.ADMIN_PASSWORD;
const demoPassword = process.env.DEMO_SEED_PASSWORD;
if (!adminEmail || !adminPassword) {
  throw new Error(
    'Thiếu ADMIN_EMAIL hoặc ADMIN_PASSWORD. Hãy khai báo trong .env theo .env.example.',
  );
}
if (args.has('--force') && config.objectStorage) {
  throw new Error('Không được dùng --force khi kho ảnh đối tượng đang bật.');
}
if (
  (process.env.NODE_ENV === 'production' || config.objectStorage) &&
  (args.has('--demo') || args.has('--enrich-demo') || args.has('--showcase')) &&
  (!demoPassword || demoPassword.length < 16 || demoPassword === adminPassword)
) {
  throw new Error('Đặt DEMO_SEED_PASSWORD riêng, tối thiểu 16 ký tự, cho demo trực tuyến.');
}

const clock = new FixedClock(new Date());
const app = await createApp(
  {
    ...config,
    ...(args.has('--demo') || refresh || showcase
      ? {
          paymentSandbox: true,
          twoFactorKey: config.twoFactorKey || randomBytes(32).toString('base64'),
        }
      : {}),
  },
  { clock },
);
try {
  if (refresh) {
    await refreshDemoVisits(app, clock);
    await seedRecoveryCases(app, clock);
  } else if (args.has('--refresh-showcase')) {
    await refreshShowcase(app, clock, (message) => console.log(message));
  } else if (args.has('--backfill-media')) {
    if (args.size !== 1) throw new Error('--backfill-media phải chạy riêng.');
    const { added, missing } = await app.get(MediaService).backfillMedium();
    console.log(`Đã bổ sung ${added} bản ảnh medium. Thiếu bản large: ${missing}.`);
    if (missing) process.exitCode = 1;
  } else {
    const dataSource = app.get(DataSource);
    if (args.has('--force')) {
      const tables = entities
        .filter((entity) => entity !== ApplicationMetadata)
        .map((entity) => `"${dataSource.getMetadata(entity).tableName}"`);
      await dataSource.query(
        `TRUNCATE ${tables.join(', ')}, idempotency_keys, pending_uploads, email_verification_tokens, account_factors, payment_checkout_sessions, payment_transactions, farm_wallets, escrow_ledger, payouts, payout_events, invoices, shipments, shipment_manifests, disputes, conversations, messages, message_revisions, conversation_reads, bid_revision_prices, bid_revision_requests, bid_line_items, rfq_line_items, cart_items, carts, retail_order_items, retail_orders, retail_checkout_groups, rfq_target_farms, tour_bookings, tour_slots, tour_experiences, wholesale_price_entries, notification_preferences, notification_outbox RESTART IDENTITY`,
      );
      // Xóa mọi marker demo/enrich (`demo`, `demo-*`, `seed:*`, `ai:*`), chỉ giữ marker schema; nếu không,
      // các bước bổ sung coi như đã chạy và bỏ qua, để lại bộ demo thiếu (ít tin, ít tài khoản).
      await dataSource.getRepository(ApplicationMetadata).delete({ key: Not('schema') });
      await rm(config.uploadsDir, { recursive: true, force: true });
      console.log('Đã xóa dữ liệu nghiệp vụ và ảnh.');
    }
    const base = await seedBase(dataSource, { email: adminEmail, password: adminPassword });
    console.log(
      `BQL: ${base.adminCreated ? 'đã tạo' : 'đã có'}; phân loại hoa mới: ${base.categoriesCreated}.`,
    );
    if (args.has('--demo')) {
      if (await dataSource.getRepository(ApplicationMetadata).existsBy({ key: 'demo' })) {
        throw new Error('Đã có dữ liệu demo. Dùng --force để xóa và dựng lại.');
      }
      await seedDemo(app, clock, (message) => console.log(message), demoPassword);
      await enrichDemo(app, (message) => console.log(message), demoPassword);
      await seedLandmarks(dataSource, (message) => console.log(message));
      await seedCommercialPhase2(app, demoPassword ?? DEMO_PASSWORD);
      await seedCommercialPhase3(app);
      await seedCommercialPhase4(app);
      await refreshDemoVisits(app, clock);
      await seedRecoveryCases(app, clock);
      console.log('Đang dựng lịch sử giao dịch demo...');
      await seedDemoHistory(app, clock, demoPassword ?? DEMO_PASSWORD);
      console.log('Đã dựng lịch sử giao dịch demo.');
      console.log(
        demoPassword
          ? 'Hoàn tất dữ liệu demo.'
          : `Hoàn tất dữ liệu demo. Mật khẩu: ${DEMO_PASSWORD}.`,
      );
    }
    if (args.has('--enrich-demo') && !args.has('--demo')) {
      await enrichDemo(app, (message) => console.log(message), demoPassword);
      await seedLandmarks(dataSource, (message) => console.log(message));
    }
    if (args.has('--showcase')) {
      await seedShowcase(
        app,
        clock,
        demoPassword ?? DEMO_PASSWORD,
        (message) => console.log(message),
        Number(process.env.SHOWCASE_SCALE ?? 1),
      );
    }
  }
} finally {
  await app.close();
}
