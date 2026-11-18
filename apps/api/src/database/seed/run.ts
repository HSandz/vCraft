import { rm } from 'node:fs/promises';
import { DataSource } from 'typeorm';
import { createApp } from '../../app.js';
import { FixedClock } from '../../common/clock.js';
import { MediaService } from '../../modules/media/media.service.js';
import { loadConfig } from '../../config.js';
import { entities } from '../entities.js';
import { ApplicationMetadata } from '../metadata.entity.js';
import { seedBase } from './base.js';
import { seedDemo } from './demo.js';
import { enrichDemo } from './enrich.js';

/**
 * Lệnh khởi tạo dữ liệu (QT-TK-07).
 *   npm run db:seed                  tài khoản BQL và phân loại hoa (idempotent)
 *   npm run db:seed -- --demo        thêm dữ liệu demo; từ chối nếu đã có dữ liệu demo
 *   npm run db:seed -- --demo --force   xóa dữ liệu nghiệp vụ và ảnh rồi dựng lại demo
 *   npm run db:seed -- --enrich-demo   bổ sung demo/ảnh Sunburst, giữ dữ liệu hiện có
 */
process.env.TZ = 'UTC';
const args = new Set(process.argv.slice(2));
if (args.has('--enrich-demo') && args.has('--force')) {
  throw new Error('--enrich-demo không dùng cùng --force: lệnh bổ sung không được xóa dữ liệu.');
}
const config = loadConfig({ ...process.env, NODE_ENV: 'test' });
const adminEmail = process.env.ADMIN_EMAIL;
const adminPassword = process.env.ADMIN_PASSWORD;
if (!adminEmail || !adminPassword) {
  throw new Error(
    'Thiếu ADMIN_EMAIL hoặc ADMIN_PASSWORD. Hãy khai báo trong .env theo .env.example.',
  );
}

const clock = new FixedClock(new Date());
const app = await createApp(config, { clock });
try {
  if (args.has('--backfill-media')) {
    if (args.size !== 1) throw new Error('--backfill-media phải chạy riêng.');
    const { added, missing } = await app.get(MediaService).backfillMedium();
    console.log(`Đã bổ sung ${added} bản ảnh medium. Thiếu bản large: ${missing}.`);
    if (missing) process.exitCode = 1;
  } else {
    const dataSource = app.get(DataSource);
    if (args.has('--force')) {
      for (const entity of entities) {
        if (entity !== ApplicationMetadata) await dataSource.getRepository(entity).clear();
      }
      await dataSource.getRepository(ApplicationMetadata).delete({ key: 'demo' });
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
      await seedDemo(app, clock, (message) => console.log(message));
      await enrichDemo(app, (message) => console.log(message));
      console.log('Hoàn tất dữ liệu demo. Mật khẩu mọi tài khoản demo: Demo12345.');
    }
    if (args.has('--enrich-demo') && !args.has('--demo')) {
      await enrichDemo(app, (message) => console.log(message));
    }
  }
} finally {
  await app.close();
}
