import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { APP_CONFIG } from '../common/tokens.js';
import type { AppConfig } from '../config.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../database/dialect/database-dialect.js';
import { Public } from '../modules/auth/auth.decorators.js';
import { ApplicationMetadata } from '../database/metadata.entity.js';

@Public()
@Controller('health')
export class HealthController {
  constructor(
    @InjectRepository(ApplicationMetadata)
    private readonly metadata: Repository<ApplicationMetadata>,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Cho giao diện biết đang chạy dữ liệu demo để hiển thị ghi chú rõ ràng (QT-CH-08). */
  @Get('meta')
  async meta(): Promise<{ demo: boolean }> {
    return { demo: (await this.metadata.findOneBy({ key: 'demo' }))?.value === '1' };
  }

  @Get()
  async check(): Promise<{ status: string; database: string }> {
    try {
      const marker = await this.metadata.findOneBy({ key: 'schema' });
      if (marker?.value !== '1') throw new Error('Schema chưa sẵn sàng.');
      return { status: 'ok', database: 'ready' };
    } catch {
      throw new ServiceUnavailableException();
    }
  }

  @Get('ready')
  async ready(): Promise<{ status: string; database: string; storage: string }> {
    try {
      await this.dialect.ping();
      if (!this.config.objectStorage) {
        await mkdir(this.config.uploadsDir, { recursive: true });
        const probe = join(this.config.uploadsDir, `.ready-${process.pid}-${Date.now()}`);
        await writeFile(probe, 'ok', 'utf8');
        await unlink(probe);
      }
      return {
        status: 'ok',
        database: 'ready',
        storage: this.config.objectStorage ? 'object' : 'ready',
      };
    } catch {
      throw new ServiceUnavailableException({ status: 'degraded', database: 'unavailable' });
    }
  }
}
